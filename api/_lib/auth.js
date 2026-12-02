"use strict";

/*
 * Administrator authentication.
 * ----------------------------
 * Passwords are hashed with scrypt from node:crypto. Sessions are random
 * 32-byte tokens; only their SHA-256 hash is stored in the database. The
 * browser receives an HttpOnly cookie, so a leaked database row cannot be
 * replayed as a session.
 */

const crypto = require("crypto");
const db = require("./db");
const { HttpError, parseCookies, serializeCookie, clientIp } = require("./http");

const SESSION_COOKIE = "pt_admin";
const CSRF_COOKIE = "pt_admin_csrf";
const SESSION_HOURS = 12;
const RENEW_BEFORE_MS = 6 * 60 * 60 * 1000;
const MAX_LOGIN_FAILURES = 5;
const LOCKOUT_MINUTES = 15;

function isSecureRequest(req) {
    const proto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim();

    if (proto) {
        return proto === "https";
    }

    return Boolean(req.socket && req.socket.encrypted);
}

function hashPassword(password, salt) {
    const useSalt = salt || crypto.randomBytes(16).toString("hex");
    const hash = crypto.scryptSync(String(password), useSalt, 64).toString("hex");

    return { hash, salt: useSalt };
}

function verifyPassword(password, salt, expectedHash) {
    try {
        const { hash } = hashPassword(password, salt);
        const left = Buffer.from(hash, "hex");
        const right = Buffer.from(String(expectedHash || ""), "hex");

        if (left.length !== right.length) {
            return false;
        }

        return crypto.timingSafeEqual(left, right);
    } catch (error) {
        return false;
    }
}

function passwordProblems(password) {
    const value = String(password || "");
    const problems = [];

    if (value.length < 12) {
        problems.push("Use at least 12 characters.");
    }

    if (!/[a-z]/.test(value) || !/[A-Z]/.test(value)) {
        problems.push("Include upper and lower case letters.");
    }

    if (!/[0-9]/.test(value)) {
        problems.push("Include at least one number.");
    }

    if (!/[^A-Za-z0-9]/.test(value)) {
        problems.push("Include at least one symbol.");
    }

    return problems;
}

function hashToken(token) {
    return crypto.createHash("sha256").update(token).digest("hex");
}

/* ------------------------------------------------------------------ */
/* Rate limiting                                                       */
/* ------------------------------------------------------------------ */

const memoryLimits = new Map();

async function rateLimit(key, limit, windowMs) {
    const now = Date.now();

    if (db.usingLocalStore()) {
        const entry = memoryLimits.get(key) || { count: 0, start: now };

        if (now - entry.start > windowMs) {
            entry.count = 0;
            entry.start = now;
        }

        entry.count += 1;
        memoryLimits.set(key, entry);

        return { allowed: entry.count <= limit, count: entry.count };
    }

    try {
        const rows = await db.select("rate_limits", { filters: [["key", "eq", key]], limit: 1 });
        const current = rows[0];

        if (!current || now - new Date(current.window_start).getTime() > windowMs) {
            if (current) {
                await db.update("rate_limits", { count: 1, window_start: new Date(now).toISOString() }, [["key", "eq", key]]);
            } else {
                await db.insert("rate_limits", { key, count: 1, window_start: new Date(now).toISOString() });
            }

            return { allowed: true, count: 1 };
        }

        const count = Number(current.count || 0) + 1;
        await db.update("rate_limits", { count }, [["key", "eq", key]]);

        return { allowed: count <= limit, count };
    } catch (error) {
        // Never lock administrators out because the limiter itself failed.
        console.error("[auth] rate limit unavailable:", error.message);
        return { allowed: true, count: 0 };
    }
}

async function resetLimit(key) {
    memoryLimits.delete(key);

    if (db.usingLocalStore()) {
        return;
    }

    try {
        await db.remove("rate_limits", [["key", "eq", key]]);
    } catch (error) {
        console.error("[auth] could not reset limit:", error.message);
    }
}

/* ------------------------------------------------------------------ */
/* Sessions                                                            */
/* ------------------------------------------------------------------ */

function setSessionCookies(res, req, token, csrfToken, maxAgeSeconds) {
    const secure = isSecureRequest(req);
    const age = maxAgeSeconds === undefined ? SESSION_HOURS * 3600 : maxAgeSeconds;

    res.setHeader("Set-Cookie", [
        serializeCookie(SESSION_COOKIE, token, {
            httpOnly: true,
            secure,
            sameSite: "Lax",
            maxAge: age
        }),
        serializeCookie(CSRF_COOKIE, csrfToken, {
            httpOnly: false,
            secure,
            sameSite: "Lax",
            maxAge: age
        })
    ]);
}

function clearSessionCookies(res, req) {
    const secure = isSecureRequest(req);

    res.setHeader("Set-Cookie", [
        serializeCookie(SESSION_COOKIE, "", { httpOnly: true, secure, sameSite: "Lax", maxAge: 0 }),
        serializeCookie(CSRF_COOKIE, "", { httpOnly: false, secure, sameSite: "Lax", maxAge: 0 })
    ]);
}

async function createSession(admin, req, res) {
    const token = crypto.randomBytes(32).toString("base64url");
    const csrfToken = crypto.randomBytes(24).toString("base64url");
    const expiresAt = new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000);

    const rows = await db.insert("admin_sessions", {
        admin_id: admin.id,
        token_hash: hashToken(token),
        csrf_token: csrfToken,
        ip: clientIp(req).slice(0, 80),
        user_agent: String(req.headers["user-agent"] || "").slice(0, 240),
        expires_at: expiresAt.toISOString()
    });

    if (!rows.length) {
        throw new HttpError(500, "The session could not be created.");
    }

    setSessionCookies(res, req, token, csrfToken);

    return { token, csrfToken, expiresAt: expiresAt.toISOString() };
}

async function getSession(req, res) {
    const cookies = parseCookies(req);
    const token = cookies[SESSION_COOKIE];

    if (!token) {
        return null;
    }

    const session = await db.findOne("admin_sessions", [["token_hash", "eq", hashToken(token)]]);

    if (!session || session.revoked_at) {
        return null;
    }

    if (new Date(session.expires_at).getTime() <= Date.now()) {
        return null;
    }

    const admin = await db.findOne("admin_users", [["id", "eq", session.admin_id]]);

    if (!admin || !admin.is_active) {
        return null;
    }

    const expiresAt = new Date(session.expires_at).getTime();

    if (res && expiresAt - Date.now() < RENEW_BEFORE_MS) {
        const nextExpiry = new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000);

        try {
            await db.update(
                "admin_sessions",
                { expires_at: nextExpiry.toISOString(), last_seen_at: new Date().toISOString() },
                [["id", "eq", session.id]]
            );
            setSessionCookies(res, req, token, session.csrf_token || cookies[CSRF_COOKIE] || "");
        } catch (error) {
            console.error("[auth] could not renew session:", error.message);
        }
    }

    return {
        admin: {
            id: admin.id,
            email: admin.email,
            name: admin.name,
            role: admin.role,
            must_change_password: Boolean(admin.must_change_password)
        },
        session,
        csrfToken: session.csrf_token || ""
    };
}

async function destroySession(req, res) {
    const cookies = parseCookies(req);
    const token = cookies[SESSION_COOKIE];

    if (token) {
        try {
            await db.update(
                "admin_sessions",
                { revoked_at: new Date().toISOString() },
                [["token_hash", "eq", hashToken(token)]]
            );
        } catch (error) {
            console.error("[auth] could not revoke session:", error.message);
        }
    }

    clearSessionCookies(res, req);
}

function assertSameOrigin(req) {
    const origin = req.headers.origin;

    if (!origin) {
        return;
    }

    const allowedHost = String(req.headers["x-forwarded-host"] || req.headers.host || "")
        .split(",")[0]
        .trim();

    let originHost = "";

    try {
        originHost = new URL(origin).host;
    } catch (error) {
        throw new HttpError(403, "The request came from an unexpected origin.");
    }

    if (!allowedHost || originHost !== allowedHost) {
        throw new HttpError(403, "The request came from an unexpected origin.");
    }
}

function requireCsrf(req, context) {
    const method = String(req.method || "GET").toUpperCase();

    if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
        return;
    }

    // Cross-site requests must not be honoured, even with a leaked cookie.
    assertSameOrigin(req);

    const header = String(req.headers["x-csrf-token"] || "");
    const expected = String(context.csrfToken || "");

    if (!header || !expected) {
        throw new HttpError(403, "This action needs a fresh security token. Reload the dashboard and try again.");
    }

    const left = Buffer.from(header);
    const right = Buffer.from(expected);

    if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) {
        throw new HttpError(403, "This action needs a fresh security token. Reload the dashboard and try again.");
    }
}

async function requireAdmin(req, res, options) {
    const context = await getSession(req, res);

    if (!context) {
        throw new HttpError(401, "Please sign in to continue.");
    }

    if (context.admin.must_change_password && !(options && options.allowPendingPassword)) {
        throw new HttpError(403, "Choose a new password before continuing.", {
            code: "PASSWORD_CHANGE_REQUIRED"
        });
    }

    if (options && options.role === "owner" && context.admin.role !== "owner") {
        throw new HttpError(403, "Only the owner account can do this.");
    }

    if (!(options && options.skipCsrf)) {
        requireCsrf(req, context);
    }

    return context;
}

/* ------------------------------------------------------------------ */
/* Audit log                                                           */
/* ------------------------------------------------------------------ */

async function recordActivity(context, action, entity, entityId, summary, req) {
    try {
        await db.insert("activity_log", {
            admin_id: context && context.admin ? context.admin.id : null,
            admin_name: context && context.admin ? context.admin.name || context.admin.email : "System",
            action: String(action || "update").slice(0, 60),
            entity: String(entity || "").slice(0, 60),
            entity_id: entityId ? String(entityId).slice(0, 80) : "",
            summary: String(summary || "").slice(0, 400),
            ip: req ? clientIp(req).slice(0, 80) : ""
        });
    } catch (error) {
        console.error("[auth] could not write activity log:", error.message);
    }
}

async function countRecentFailures(email) {
    const admin = await db.findOne("admin_users", [["email", "eq", String(email || "").toLowerCase()]]);
    return admin;
}

module.exports = {
    SESSION_COOKIE,
    CSRF_COOKIE,
    MAX_LOGIN_FAILURES,
    LOCKOUT_MINUTES,
    hashPassword,
    verifyPassword,
    passwordProblems,
    createSession,
    getSession,
    destroySession,
    requireAdmin,
    requireCsrf,
    assertSameOrigin,
    recordActivity,
    rateLimit,
    resetLimit,
    findAdminByEmail: countRecentFailures,
    isSecureRequest
};
