"use strict";

/*
 * Admin API router.
 * -----------------
 * One protected endpoint for the whole dashboard:
 *
 *   POST   /api/admin/login
 *   POST   /api/admin/logout
 *   GET    /api/admin/session
 *   POST   /api/admin/password
 *   GET    /api/admin/overview
 *   GET    /api/admin/activity
 *   GET    /api/admin/content/:entity
 *   GET    /api/admin/content/:entity/:id
 *   POST   /api/admin/content/:entity
 *   POST   /api/admin/content/:entity/reorder
 *   PATCH  /api/admin/content/:entity/:id
 *   DELETE /api/admin/content/:entity/:id
 *   GET    /api/admin/settings
 *   PATCH  /api/admin/settings
 *   GET    /api/admin/admins
 *   POST   /api/admin/admins
 *   PATCH  /api/admin/admins/:id
 *   DELETE /api/admin/admins/:id
 *   POST   /api/admin/upload
 *   GET    /api/admin/youtube?url=
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const db = require("./_lib/db");
const auth = require("./_lib/auth");
const content = require("./_lib/content");
const {
    HttpError,
    sendJson,
    readJson,
    cleanText,
    isEmail,
    parseDate
} = require("./_lib/http");

const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
const LAGOS_OFFSET = "+01:00";

/* ------------------------------------------------------------------ */
/* Entity definitions                                                  */
/* ------------------------------------------------------------------ */

const STATUS_VALUES = ["draft", "published", "archived"];

function validateUrl(value) {
    const text = String(value || "").trim();

    if (!text) {
        return "";
    }

    if (/^https:\/\/[^\s]+$/i.test(text) || /^\.?\/[^\s]*$/.test(text)) {
        return text;
    }

    throw new HttpError(400, "Links must start with https:// or /.");
}

function toLagosIso(value) {
    if (!value) {
        return null;
    }

    const text = String(value).trim();

    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
        return new Date(text + "T00:00:00" + LAGOS_OFFSET).toISOString();
    }

    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(text)) {
        return new Date(text + LAGOS_OFFSET).toISOString();
    }

    return parseDate(text);
}

const ENTITIES = {
    events: {
        table: "events",
        label: "Event",
        order: "starts_at.asc",
        search: ["title", "description", "venue"],
        fields: {
            title: { type: "text", max: 160, required: true },
            description: { type: "longtext", max: 4000 },
            starts_at: { type: "datetime" },
            ends_at: { type: "datetime" },
            all_day: { type: "bool" },
            venue: { type: "text", max: 200 },
            poster_url: { type: "url" },
            is_featured: { type: "bool" },
            sort_order: { type: "int" },
            status: { type: "status" }
        }
    },
    slides: {
        table: "carousel_slides",
        label: "Carousel slide",
        order: "sort_order.asc",
        search: ["title", "subtitle"],
        fields: {
            title: { type: "text", max: 160 },
            subtitle: { type: "text", max: 240 },
            image_url: { type: "url", required: true },
            alt_text: { type: "text", max: 240 },
            cta_label: { type: "text", max: 60 },
            cta_url: { type: "url" },
            sort_order: { type: "int" },
            status: { type: "status" }
        }
    },
    media: {
        table: "media",
        label: "Sermon",
        order: "published_on.desc",
        search: ["title", "description", "category"],
        fields: {
            title: { type: "text", max: 200, required: true },
            description: { type: "longtext", max: 4000 },
            youtube_url: { type: "url" },
            youtube_id: { type: "text", max: 40 },
            thumbnail_url: { type: "url" },
            category: { type: "text", max: 60 },
            published_on: { type: "date" },
            sort_order: { type: "int" },
            status: { type: "status" }
        }
    },
    announcements: {
        table: "announcements",
        label: "Announcement",
        order: "created_at.desc",
        search: ["title", "body"],
        fields: {
            title: { type: "text", max: 160, required: true },
            body: { type: "longtext", max: 2000, required: true },
            starts_at: { type: "datetime" },
            expires_at: { type: "datetime" },
            is_pinned: { type: "bool" },
            sort_order: { type: "int" },
            status: { type: "status" }
        }
    },
    faqs: {
        table: "faqs",
        label: "Question",
        order: "sort_order.asc",
        search: ["question", "answer"],
        fields: {
            question: { type: "text", max: 240, required: true },
            answer: { type: "longtext", max: 4000, required: true },
            category_id: { type: "uuid" },
            sort_order: { type: "int" },
            status: { type: "status" }
        }
    },
    "faq-categories": {
        table: "faq_categories",
        label: "FAQ category",
        order: "sort_order.asc",
        search: ["name"],
        fields: {
            name: { type: "text", max: 80, required: true },
            sort_order: { type: "int" },
            status: { type: "status" }
        }
    },
    services: {
        table: "services",
        label: "Service",
        order: "sort_order.asc",
        search: ["name", "day_label", "description"],
        fields: {
            name: { type: "text", max: 120, required: true },
            category: { type: "enum", values: ["sunday", "weekday", "special"], required: true },
            day_label: { type: "text", max: 80 },
            time_label: { type: "text", max: 80 },
            description: { type: "text", max: 400 },
            note: { type: "text", max: 400 },
            sort_order: { type: "int" },
            status: { type: "status" }
        }
    },
    pastors: {
        table: "pastors",
        label: "Pastor",
        order: "sort_order.asc",
        search: ["name", "role"],
        fields: {
            name: { type: "text", max: 120, required: true },
            role: { type: "text", max: 120 },
            photo_url: { type: "url" },
            bio: { type: "longtext", max: 2000 },
            sort_order: { type: "int" },
            status: { type: "status" }
        }
    },
    giving: {
        table: "giving_accounts",
        label: "Giving account",
        order: "sort_order.asc",
        ownerOnly: true,
        financial: true,
        search: ["purpose", "bank_name", "account_name"],
        fields: {
            purpose: { type: "text", max: 120, required: true },
            bank_name: { type: "text", max: 120, required: true },
            account_name: { type: "text", max: 160, required: true },
            account_number: { type: "text", max: 34, required: true },
            sort_order: { type: "int" },
            status: { type: "status" }
        }
    },
    fellowships: {
        table: "house_fellowships",
        label: "House fellowship",
        order: "sort_order.asc",
        search: ["name", "address", "leader"],
        fields: {
            name: { type: "text", max: 160, required: true },
            address: { type: "text", max: 300 },
            leader: { type: "text", max: 120 },
            phone: { type: "text", max: 40 },
            is_online: { type: "bool" },
            notes: { type: "text", max: 400 },
            sort_order: { type: "int" },
            status: { type: "status" }
        }
    },
    gallery: {
        table: "gallery_images",
        label: "Gallery image",
        order: "sort_order.asc",
        search: ["caption", "category"],
        fields: {
            image_url: { type: "url", required: true },
            caption: { type: "text", max: 240 },
            category: { type: "text", max: 60 },
            taken_on: { type: "date" },
            sort_order: { type: "int" },
            status: { type: "status" }
        }
    }
};

const SETTINGS_FIELDS = {
    church_name: { type: "text", max: 120 },
    tagline: { type: "text", max: 160 },
    address_line1: { type: "text", max: 200 },
    address_line2: { type: "text", max: 200 },
    phone: { type: "text", max: 40 },
    whatsapp: { type: "text", max: 40 },
    email: { type: "text", max: 160 },
    office_hours: { type: "text", max: 200 },
    about_intro: { type: "longtext", max: 4000 },
    about_history: { type: "longtext", max: 6000 },
    vision: { type: "longtext", max: 2000 },
    mission: { type: "longtext", max: 2000 },
    scripture_verse: { type: "longtext", max: 600 },
    scripture_reference: { type: "text", max: 60 },
    logo_url: { type: "url" },
    giving_note: { type: "longtext", max: 1200 },
    youtube_url: { type: "url" },
    instagram_url: { type: "url" },
    facebook_url: { type: "url" }
};

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

function coerceField(name, spec, value) {
    if (spec.type === "bool") {
        return Boolean(value);
    }

    if (spec.type === "int") {
        const number = Number(value);
        return Number.isFinite(number) ? Math.trunc(number) : 0;
    }

    if (spec.type === "datetime") {
        return toLagosIso(value);
    }

    if (spec.type === "date") {
        const text = String(value || "").trim();
        return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
    }

    if (spec.type === "status") {
        if (value === undefined || value === null || value === "") {
            return "draft";
        }

        if (!STATUS_VALUES.includes(value)) {
            throw new HttpError(400, "Choose a valid status (draft, published or archived).");
        }

        return value;
    }

    if (spec.type === "enum") {
        if (!spec.values.includes(value)) {
            throw new HttpError(400, "Choose one of: " + spec.values.join(", ") + ".");
        }

        return value;
    }

    if (spec.type === "url") {
        return validateUrl(value);
    }

    if (spec.type === "uuid") {
        const text = String(value || "").trim();
        return /^[0-9a-f-]{36}$/i.test(text) ? text : null;
    }

    const text = cleanText(value, spec.max || 500);

    if (spec.required && !text) {
        throw new HttpError(400, "The " + name.replace(/_/g, " ") + " field is required.");
    }

    if (spec.max && String(value || "").length > spec.max) {
        throw new HttpError(400, "The " + name.replace(/_/g, " ") + " field is too long.");
    }

    return text;
}

function buildPayload(definition, body, partial) {
    const payload = {};

    Object.keys(definition.fields).forEach(function (name) {
        const spec = definition.fields[name];
        const hasValue = Object.prototype.hasOwnProperty.call(body, name);

        if (!hasValue) {
            if (!partial && spec.required) {
                throw new HttpError(400, "The " + name.replace(/_/g, " ") + " field is required.");
            }

            return;
        }

        payload[name] = coerceField(name, spec, body[name]);
    });

    if (!partial) {
        if (!Object.prototype.hasOwnProperty.call(payload, "status")) {
            payload.status = "draft";
        }

        if (!Object.prototype.hasOwnProperty.call(payload, "sort_order")) {
            payload.sort_order = 0;
        }
    }

    return payload;
}

function searchRows(rows, columns, term) {
    if (!term) {
        return rows;
    }

    const needle = String(term).toLowerCase();

    return rows.filter(function (row) {
        return columns.some(function (column) {
            return String(row[column] || "").toLowerCase().includes(needle);
        });
    });
}

function publicAdmin(row) {
    return {
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role,
        is_active: row.is_active,
        must_change_password: row.must_change_password,
        last_login_at: row.last_login_at,
        created_at: row.created_at
    };
}

/* ------------------------------------------------------------------ */
/* Route helpers                                                       */
/* ------------------------------------------------------------------ */

function entityFromSlug(slug) {
    const definition = ENTITIES[slug];

    if (!definition) {
        throw new HttpError(404, "That content section does not exist.");
    }

    return definition;
}

async function bumpVersion() {
    return db.nextVersion();
}

async function listEntity(slug, url) {
    const definition = entityFromSlug(slug);
    const status = url.searchParams.get("status") || "all";
    const term = url.searchParams.get("q") || "";
    const filters = [];

    if (status !== "all") {
        if (!STATUS_VALUES.includes(status)) {
            throw new HttpError(400, "Unknown status filter.");
        }

        filters.push(["status", "eq", status]);
    }

    let rows = await db.select(definition.table, { filters, order: definition.order });
    rows = searchRows(rows, definition.search, term);

    return { rows, total: rows.length };
}

/* ------------------------------------------------------------------ */
/* Authentication routes                                               */
/* ------------------------------------------------------------------ */

async function handleLogin(req, res, body) {
    auth.assertSameOrigin(req);

    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown");

    const ipLimit = await auth.rateLimit("login:ip:" + ip, 20, 15 * 60 * 1000);

    if (!ipLimit.allowed) {
        throw new HttpError(429, "Too many sign-in attempts. Please wait 15 minutes and try again.");
    }

    if (!email || !password) {
        throw new HttpError(400, "Enter your email address and password.");
    }

    const emailLimit = await auth.rateLimit("login:email:" + email, 10, 15 * 60 * 1000);

    if (!emailLimit.allowed) {
        throw new HttpError(429, "Too many sign-in attempts. Please wait 15 minutes and try again.");
    }

    const admin = await auth.findAdminByEmail(email);
    const genericFailure = new HttpError(401, "That email address and password do not match.");

    if (!admin || !admin.is_active) {
        throw genericFailure;
    }

    if (admin.locked_until && new Date(admin.locked_until).getTime() > Date.now()) {
        throw new HttpError(429, "This account is locked for a few minutes after repeated failed attempts.");
    }

    if (!auth.verifyPassword(password, admin.password_salt, admin.password_hash)) {
        const attempts = Number(admin.failed_attempts || 0) + 1;
        const patch = { failed_attempts: attempts };

        if (attempts >= auth.MAX_LOGIN_FAILURES) {
            patch.locked_until = new Date(Date.now() + auth.LOCKOUT_MINUTES * 60000).toISOString();
            patch.failed_attempts = 0;
        }

        await db.update("admin_users", patch, [["id", "eq", admin.id]]);
        await auth.recordActivity(null, "login-failed", "admin", admin.id, "Failed sign-in for " + email, req);
        throw genericFailure;
    }

    await db.update(
        "admin_users",
        {
            failed_attempts: 0,
            locked_until: null,
            last_login_at: new Date().toISOString()
        },
        [["id", "eq", admin.id]]
    );

    const session = await auth.createSession(admin, req, res);
    const context = { admin: { id: admin.id, email: admin.email, name: admin.name, role: admin.role } };

    await auth.recordActivity(context, "login", "admin", admin.id, "Signed in", req);
    await auth.resetLimit("login:email:" + email);

    return {
        admin: publicAdmin({ ...admin, last_login_at: new Date().toISOString(), failed_attempts: 0 }),
        csrfToken: session.csrfToken
    };
}

async function handleSession(req, res) {
    const context = await auth.getSession(req, res);

    if (!context) {
        throw new HttpError(401, "Please sign in to continue.");
    }

    return {
        admin: context.admin,
        csrfToken: context.csrfToken,
        database: db.isConfigured() ? "supabase" : db.usingLocalStore() ? "local" : "unconfigured"
    };
}

async function handlePassword(req, res, body) {
    const context = await auth.requireAdmin(req, res, { allowPendingPassword: true });

    if (!body.currentPassword || !body.newPassword) {
        throw new HttpError(400, "Enter your current password and a new password.");
    }

    const admin = await db.findOne("admin_users", [["id", "eq", context.admin.id]]);

    if (!admin || !auth.verifyPassword(body.currentPassword, admin.password_salt, admin.password_hash)) {
        throw new HttpError(400, "Your current password is not correct.");
    }

    const problems = auth.passwordProblems(body.newPassword);

    if (problems.length) {
        throw new HttpError(400, problems.join(" "));
    }

    if (body.newPassword !== body.confirmPassword) {
        throw new HttpError(400, "The two new passwords do not match.");
    }

    if (auth.verifyPassword(body.newPassword, admin.password_salt, admin.password_hash)) {
        throw new HttpError(400, "Choose a password you have not used before.");
    }

    const hashed = auth.hashPassword(body.newPassword);

    await db.update(
        "admin_users",
        {
            password_hash: hashed.hash,
            password_salt: hashed.salt,
            must_change_password: false,
            failed_attempts: 0,
            locked_until: null
        },
        [["id", "eq", admin.id]]
    );

    // Sign out every other device.
    const sessions = await db.select("admin_sessions", { filters: [["admin_id", "eq", admin.id]] });

    await Promise.all(
        sessions
            .filter(function (session) {
                return !session.revoked_at && session.id !== context.session.id;
            })
            .map(function (session) {
                return db.update("admin_sessions", { revoked_at: new Date().toISOString() }, [["id", "eq", session.id]]);
            })
    );

    await auth.recordActivity(context, "password", "admin", admin.id, "Changed their password", req);

    return { message: "Your password has been updated." };
}

/* ------------------------------------------------------------------ */
/* Content routes                                                      */
/* ------------------------------------------------------------------ */

async function handleContent(req, res, segments, url, body) {
    const slug = segments[1];
    const definition = entityFromSlug(slug);
    const id = segments[2];
    const action = segments[3];
    const method = String(req.method || "GET").toUpperCase();

    const context = await auth.requireAdmin(req, res, {
        role: definition.ownerOnly ? "owner" : undefined
    });

    if (method === "GET" && !id) {
        return listEntity(slug, url);
    }

    if (method === "GET" && id) {
        const row = await db.findOne(definition.table, [["id", "eq", id]]);

        if (!row) {
            throw new HttpError(404, definition.label + " not found.");
        }

        return { row };
    }

    if (method === "POST" && id === "reorder") {
        if (!Array.isArray(body.ids)) {
            throw new HttpError(400, "Send the new order as a list of ids.");
        }

        await Promise.all(
            body.ids.map(function (rowId, index) {
                return db.update(definition.table, { sort_order: index + 1 }, [["id", "eq", rowId]]);
            })
        );

        await auth.recordActivity(context, "reorder", slug, "", "Reordered " + body.ids.length + " items", req);

        return { message: "Order saved.", version: await bumpVersion() };
    }

    if (method === "POST") {
        const payload = buildPayload(definition, body, false);

        if (definition.table === "services" && !payload.sort_order) {
            const existing = await db.select(definition.table, { filters: [["category", "eq", payload.category]] });
            payload.sort_order = existing.length + 1;
        }

        if (!payload.sort_order) {
            const existing = await db.select(definition.table, {});
            payload.sort_order = existing.length + 1;
        }

        const rows = await db.insert(definition.table, payload);

        if (!rows.length) {
            throw new HttpError(500, "The " + definition.label.toLowerCase() + " could not be saved.");
        }

        await auth.recordActivity(
            context,
            "create",
            slug,
            rows[0].id,
            "Added " + definition.label.toLowerCase() + ': ' + (payload.title || payload.name || payload.question || payload.purpose || "")
        );

        return {
            row: rows[0],
            message: definition.label + " saved.",
            version: await bumpVersion()
        };
    }

    if (!id) {
        throw new HttpError(400, "Which item should change?");
    }

    const existing = await db.findOne(definition.table, [["id", "eq", id]]);

    if (!existing) {
        throw new HttpError(404, definition.label + " not found.");
    }

    if (method === "PATCH") {
        const payload = buildPayload(definition, body, true);

        if (definition.financial && payload.account_number && payload.account_number !== existing.account_number) {
            if (body.confirmFinancial !== true) {
                throw new HttpError(
                    428,
                    "Bank account numbers can only change after a second confirmation."
                );
            }

            await auth.recordActivity(
                context,
                "financial-change",
                slug,
                id,
                "Account number for " + existing.purpose + " changed (was ending " + String(existing.account_number).slice(-4) + ")"
            );
        }

        const rows = await db.update(definition.table, payload, [["id", "eq", id]]);

        await auth.recordActivity(
            context,
            "update",
            slug,
            id,
            "Updated " + definition.label.toLowerCase() + ': ' + (payload.title || payload.name || payload.question || payload.purpose || existing.title || existing.name || existing.question || existing.purpose || "")
        );

        return {
            row: rows[0] || existing,
            message: definition.label + " updated.",
            version: await bumpVersion()
        };
    }

    if (method === "DELETE") {
        await db.remove(definition.table, [["id", "eq", id]]);
        await auth.recordActivity(
            context,
            "delete",
            slug,
            id,
            "Deleted " + definition.label.toLowerCase() + ': ' + (existing.title || existing.name || existing.question || "")
        );

        return { message: definition.label + " deleted.", version: await bumpVersion() };
    }

    throw new HttpError(405, "Method not allowed.");
}

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

async function handleSettings(req, res, body) {
    const method = String(req.method || "GET").toUpperCase();

    if (method === "GET") {
        await auth.requireAdmin(req, res);
        const row = await db.findOne("site_settings", [["id", "eq", 1]]);
        return { settings: row || {} };
    }

    const context = await auth.requireAdmin(req, res, { role: "owner" });
    const patch = {};

    Object.keys(SETTINGS_FIELDS).forEach(function (name) {
        if (!Object.prototype.hasOwnProperty.call(body, name)) {
            return;
        }

        const value = coerceField(name, SETTINGS_FIELDS[name], body[name]);
        patch[name] = value;
    });

    if (!Object.keys(patch).length) {
        throw new HttpError(400, "There is nothing to save.");
    }

    if (patch.email && !isEmail(patch.email)) {
        throw new HttpError(400, "Enter a valid email address.");
    }

    const existing = await db.findOne("site_settings", [["id", "eq", 1]]);

    if (!existing) {
        await db.insert("site_settings", { id: 1, ...patch });
    } else {
        await db.update("site_settings", patch, [["id", "eq", 1]]);
    }

    await auth.recordActivity(context, "update", "settings", "1", "Updated church information");

    return { message: "Church information saved.", version: await bumpVersion() };
}

/* ------------------------------------------------------------------ */
/* Administrators                                                      */
/* ------------------------------------------------------------------ */

async function handleAdmins(req, res, segments, body) {
    const method = String(req.method || "GET").toUpperCase();
    const context = await auth.requireAdmin(req, res, { role: "owner" });
    const id = segments[1];

    if (method === "GET") {
        const rows = await db.select("admin_users", { order: "created_at.asc" });
        return { admins: rows.map(publicAdmin) };
    }

    if (method === "POST") {
        const name = cleanText(body.name, 120);
        const email = String(body.email || "").trim().toLowerCase();
        const role = body.role === "owner" ? "owner" : "editor";

        if (!name) {
            throw new HttpError(400, "Enter the administrator's name.");
        }

        if (!isEmail(email)) {
            throw new HttpError(400, "Enter a valid email address.");
        }

        const problems = auth.passwordProblems(body.password);

        if (problems.length) {
            throw new HttpError(400, problems.join(" "));
        }

        const existing = await db.findOne("admin_users", [["email", "eq", email]]);

        if (existing) {
            throw new HttpError(409, "An administrator already uses that email address.");
        }

        const hashed = auth.hashPassword(body.password);

        const rows = await db.insert("admin_users", {
            name,
            email,
            role,
            password_hash: hashed.hash,
            password_salt: hashed.salt,
            must_change_password: true
        });

        await auth.recordActivity(context, "create", "admin", rows[0].id, "Added administrator " + email);

        return { admin: publicAdmin(rows[0]), message: "Administrator added. Share the temporary password privately." };
    }

    if (!id) {
        throw new HttpError(400, "Which administrator should change?");
    }

    const target = await db.findOne("admin_users", [["id", "eq", id]]);

    if (!target) {
        throw new HttpError(404, "Administrator not found.");
    }

    if (method === "PATCH") {
        const patch = {};

        if (Object.prototype.hasOwnProperty.call(body, "name")) {
            patch.name = cleanText(body.name, 120);

            if (!patch.name) {
                throw new HttpError(400, "Enter the administrator's name.");
            }
        }

        if (Object.prototype.hasOwnProperty.call(body, "role")) {
            if (!["owner", "editor"].includes(body.role)) {
                throw new HttpError(400, "Choose owner or editor.");
            }

            if (target.id === context.admin.id && body.role !== "owner") {
                throw new HttpError(400, "You cannot remove your own owner access.");
            }

            patch.role = body.role;
        }

        if (Object.prototype.hasOwnProperty.call(body, "is_active")) {
            if (target.id === context.admin.id && body.is_active === false) {
                throw new HttpError(400, "You cannot deactivate your own account.");
            }

            patch.is_active = Boolean(body.is_active);
        }

        if (body.password) {
            const problems = auth.passwordProblems(body.password);

            if (problems.length) {
                throw new HttpError(400, problems.join(" "));
            }

            const hashed = auth.hashPassword(body.password);
            patch.password_hash = hashed.hash;
            patch.password_salt = hashed.salt;
            patch.must_change_password = true;
            patch.failed_attempts = 0;
            patch.locked_until = null;

            await db.update("admin_sessions", { revoked_at: new Date().toISOString() }, [["admin_id", "eq", id]]);
        }

        if (body.revokeSessions === true) {
            await db.update("admin_sessions", { revoked_at: new Date().toISOString() }, [["admin_id", "eq", id]]);
        }

        const rows = Object.keys(patch).length
            ? await db.update("admin_users", patch, [["id", "eq", id]])
            : [target];

        await auth.recordActivity(context, "update", "admin", id, "Updated administrator " + target.email);

        return { admin: publicAdmin(rows[0] || target), message: "Administrator updated." };
    }

    if (method === "DELETE") {
        if (target.id === context.admin.id) {
            throw new HttpError(400, "You cannot delete your own account.");
        }

        const owners = await db.select("admin_users", {
            filters: [
                ["role", "eq", "owner"],
                ["is_active", "eq", true]
            ]
        });

        if (target.role === "owner" && owners.length <= 1) {
            throw new HttpError(400, "At least one active owner account must remain.");
        }

        await db.remove("admin_users", [["id", "eq", id]]);
        await db.remove("admin_sessions", [["admin_id", "eq", id]]);
        await auth.recordActivity(context, "delete", "admin", id, "Deleted administrator " + target.email);

        return { message: "Administrator deleted." };
    }

    throw new HttpError(405, "Method not allowed.");
}

/* ------------------------------------------------------------------ */
/* Overview                                                            */
/* ------------------------------------------------------------------ */

async function handleOverview(req, res) {
    await auth.requireAdmin(req, res);

    const [events, media, announcements, faqs, giving, fellowships, gallery, slides, services, pastors, activity] =
        await Promise.all([
            db.select("events", { order: "updated_at.desc" }),
            db.select("media", { order: "updated_at.desc" }),
            db.select("announcements", { order: "updated_at.desc" }),
            db.select("faqs", { order: "updated_at.desc" }),
            db.select("giving_accounts", { order: "updated_at.desc" }),
            db.select("house_fellowships", { order: "updated_at.desc" }),
            db.select("gallery_images", { order: "updated_at.desc" }),
            db.select("carousel_slides", { order: "updated_at.desc" }),
            db.select("services", { order: "updated_at.desc" }),
            db.select("pastors", { order: "updated_at.desc" }),
            db.select("activity_log", { order: "created_at.desc", limit: 10 })
        ]);

    function countByStatus(rows, status) {
        return rows.filter(function (row) {
            return row.status === status;
        }).length;
    }

    const upcoming = events
        .filter(function (event) {
            return event.status === "published" && event.starts_at && new Date(event.starts_at).getTime() >= Date.now() - 12 * 3600 * 1000;
        })
        .sort(function (a, b) {
            return new Date(a.starts_at) - new Date(b.starts_at);
        })
        .slice(0, 5);

    const recent = []

        .concat(events.map(function (row) { return { type: "Event", title: row.title, status: row.status, updated_at: row.updated_at }; }))
        .concat(media.map(function (row) { return { type: "Sermon", title: row.title, status: row.status, updated_at: row.updated_at }; }))
        .concat(announcements.map(function (row) { return { type: "Announcement", title: row.title, status: row.status, updated_at: row.updated_at }; }))
        .concat(faqs.map(function (row) { return { type: "Question", title: row.question, status: row.status, updated_at: row.updated_at }; }))
        .concat(slides.map(function (row) { return { type: "Carousel", title: row.title || "Slide", status: row.status, updated_at: row.updated_at }; }))
        .sort(function (a, b) {
            return new Date(b.updated_at) - new Date(a.updated_at);
        })
        .slice(0, 6);

    return {
        counts: {
            events: { total: events.length, published: countByStatus(events, "published"), draft: countByStatus(events, "draft") },
            media: { total: media.length, published: countByStatus(media, "published"), draft: countByStatus(media, "draft") },
            announcements: { total: announcements.length, published: countByStatus(announcements, "published"), draft: countByStatus(announcements, "draft") },
            faqs: { total: faqs.length, published: countByStatus(faqs, "published"), draft: countByStatus(faqs, "draft") },
            giving: { total: giving.length, published: countByStatus(giving, "published"), draft: countByStatus(giving, "draft") },
            fellowships: { total: fellowships.length, published: countByStatus(fellowships, "published"), draft: countByStatus(fellowships, "draft") },
            gallery: { total: gallery.length, published: countByStatus(gallery, "published"), draft: countByStatus(gallery, "draft") },
            slides: { total: slides.length, published: countByStatus(slides, "published"), draft: countByStatus(slides, "draft") },
            services: { total: services.length, published: countByStatus(services, "published"), draft: countByStatus(services, "draft") },
            pastors: { total: pastors.length, published: countByStatus(pastors, "published"), draft: countByStatus(pastors, "draft") }
        },
        upcoming,
        recent,
        activity
    };
}

/* ------------------------------------------------------------------ */
/* Uploads                                                             */
/* ------------------------------------------------------------------ */

const UPLOAD_FOLDERS = ["events", "slides", "media", "gallery", "pastors", "church"];

const ALLOWED_IMAGES = {
    "image/jpeg": { extension: "jpg", magic: [0xff, 0xd8, 0xff] },
    "image/png": { extension: "png", magic: [0x89, 0x50, 0x4e, 0x47] },
    "image/webp": { extension: "webp", magic: [0x52, 0x49, 0x46, 0x46] },
    "image/gif": { extension: "gif", magic: [0x47, 0x49, 0x46, 0x38] }
};

function slugify(value) {
    return String(value || "image")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 48) || "image";
}

async function handleUpload(req, res, body) {
    const context = await auth.requireAdmin(req, res);
    const allowed = await auth.rateLimit("upload:" + context.admin.id, 80, 60 * 60 * 1000);

    if (!allowed.allowed) {
        throw new HttpError(429, "Upload limit reached for this hour. Please try again later.");
    }

    const folder = UPLOAD_FOLDERS.includes(body.folder) ? body.folder : "church";
    const contentType = String(body.contentType || "").toLowerCase();
    const format = ALLOWED_IMAGES[contentType];

    if (!format) {
        throw new HttpError(400, "Upload a JPEG, PNG, WebP or GIF image.");
    }

    const raw = String(body.data || "");
    const base64 = raw.includes(",") && raw.startsWith("data:") ? raw.slice(raw.indexOf(",") + 1) : raw;

    let buffer;

    try {
        buffer = Buffer.from(base64, "base64");
    } catch (error) {
        throw new HttpError(400, "The image could not be read.");
    }

    if (!buffer.length) {
        throw new HttpError(400, "The image is empty.");
    }

    if (buffer.length > MAX_UPLOAD_BYTES) {
        throw new HttpError(413, "Images must be smaller than 3 MB after resizing.");
    }

    const matchesMagic = format.magic.every(function (byte, index) {
        return buffer[index] === byte;
    });

    if (!matchesMagic) {
        throw new HttpError(400, "That file is not a valid " + contentType + " image.");
    }

    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const filename = slugify(body.filename ? String(body.filename).replace(/\.[^.]+$/, "") : "image");
    const objectPath = folder + "/" + stamp + "-" + filename + "-" + crypto.randomBytes(4).toString("hex") + "." + format.extension;

    if (db.isConfigured()) {
        const url = await db.storeFile("media", objectPath, buffer, contentType);
        return { url, path: objectPath, message: "Image uploaded." };
    }

    if (db.usingLocalStore()) {
        const target = path.join(db.ROOT, "assets", "uploads", objectPath);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, buffer);

        return { url: "/assets/uploads/" + objectPath, path: objectPath, message: "Image uploaded." };
    }

    throw new HttpError(503, "Image storage is not configured.");
}

/* ------------------------------------------------------------------ */
/* YouTube lookup                                                      */
/* ------------------------------------------------------------------ */

function youtubeIdFromUrl(value) {
    const text = String(value || "").trim();

    if (/^[A-Za-z0-9_-]{11}$/.test(text)) {
        return text;
    }

    try {
        const url = new URL(text);
        const host = url.hostname.replace(/^www\./, "");

        if (host === "youtu.be") {
            return url.pathname.split("/").filter(Boolean)[0] || "";
        }

        if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
            if (url.pathname === "/watch") {
                return url.searchParams.get("v") || "";
            }

            const parts = url.pathname.split("/").filter(Boolean);

            if (["embed", "shorts", "live", "v"].includes(parts[0])) {
                return parts[1] || "";
            }
        }
    } catch (error) {
        return "";
    }

    return "";
}

async function handleYoutube(req, res, url) {
    await auth.requireAdmin(req, res);

    const videoId = youtubeIdFromUrl(url.searchParams.get("url") || "");

    if (!videoId) {
        throw new HttpError(400, "That does not look like a YouTube video link.");
    }

    const thumbnail = "https://i.ytimg.com/vi/" + videoId + "/hqdefault.jpg";
    let title = "";

    try {
        const response = await fetch(
            "https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent("https://www.youtube.com/watch?v=" + videoId),
            { headers: { "User-Agent": "PraiseTabernacleCMS/1.0" } }
        );

        if (response.ok) {
            const data = await response.json();
            title = cleanText(data.title, 200);
        }
    } catch (error) {
        // The thumbnail and video id are still useful without the title.
    }

    return {
        videoId,
        title,
        thumbnail,
        embedUrl: "https://www.youtube.com/watch?v=" + videoId
    };
}

/* ------------------------------------------------------------------ */
/* Handler                                                             */
/* ------------------------------------------------------------------ */

module.exports = async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Frame-Options", "DENY");

    const url = new URL(req.url, "http://localhost");

    // Plain Vercel functions only match one dynamic path segment, so
    // vercel.json rewrites /api/admin/* to /api/admin?rest=* and the rest of
    // the route travels in the query string. Local development keeps using
    // the original pathname.
    const rest = url.searchParams.get("rest");
    const routePath =
        rest === null ? url.pathname.replace(/^\/api\/admin\/?/, "") : rest;
    const segments = routePath.split("/").filter(Boolean);
    const route = segments[0] || "";
    const method = String(req.method || "GET").toUpperCase();

    try {
        if (!db.isConfigured() && !db.usingLocalStore()) {
            throw new HttpError(
                503,
                "The dashboard database is not configured yet. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY."
            );
        }

        if (route === "login") {
            if (method !== "POST") {
                throw new HttpError(405, "Method not allowed.");
            }

            const body = await readJson(req);
            return sendJson(res, 200, { ok: true, ...(await handleLogin(req, res, body)) });
        }

        if (route === "logout") {
            auth.assertSameOrigin(req);

            const context = await auth.getSession(req, res);

            await auth.destroySession(req, res);

            if (context) {
                await auth.recordActivity(context, "logout", "admin", context.admin.id, "Signed out", req);
            }

            return sendJson(res, 200, { ok: true, message: "Signed out." });
        }

        if (route === "session") {
            return sendJson(res, 200, { ok: true, ...(await handleSession(req, res)) });
        }

        if (route === "password") {
            if (method !== "POST") {
                throw new HttpError(405, "Method not allowed.");
            }

            const body = await readJson(req);
            return sendJson(res, 200, { ok: true, ...(await handlePassword(req, res, body)) });
        }

        if (route === "overview") {
            return sendJson(res, 200, { ok: true, ...(await handleOverview(req, res)) });
        }

        if (route === "activity") {
            await auth.requireAdmin(req, res);
            const limit = Math.min(Number(url.searchParams.get("limit")) || 50, 200);
            const rows = await db.select("activity_log", { order: "created_at.desc", limit });
            return sendJson(res, 200, { ok: true, activity: rows });
        }

        if (route === "content") {
            const body = method === "GET" ? {} : await readJson(req);
            return sendJson(res, 200, { ok: true, ...(await handleContent(req, res, segments, url, body)) });
        }

        if (route === "settings") {
            const body = method === "GET" ? {} : await readJson(req);
            return sendJson(res, 200, { ok: true, ...(await handleSettings(req, res, body)) });
        }

        if (route === "admins") {
            const body = method === "GET" ? {} : await readJson(req);
            return sendJson(res, 200, { ok: true, ...(await handleAdmins(req, res, segments, body)) });
        }

        if (route === "upload") {
            if (method !== "POST") {
                throw new HttpError(405, "Method not allowed.");
            }

            const body = await readJson(req, 4.5 * 1024 * 1024);
            return sendJson(res, 200, { ok: true, ...(await handleUpload(req, res, body)) });
        }

        if (route === "youtube") {
            return sendJson(res, 200, { ok: true, ...(await handleYoutube(req, res, url)) });
        }

        if (route === "public-check") {
            await auth.requireAdmin(req, res);
            const bundle = await content.buildBundle();
            return sendJson(res, 200, { ok: true, bundle });
        }

        throw new HttpError(404, "Unknown admin route.");
    } catch (error) {
        const status = error instanceof HttpError ? error.statusCode : error.statusCode || 500;

        if (status >= 500) {
            console.error("[admin]", error);
        }

        return sendJson(res, status, {
            ok: false,
            message:
                error instanceof HttpError
                    ? error.message
                    : error.message === "fetch failed"
                      ? "The database could not be reached."
                      : "Something went wrong. Please try again.",
            details: error instanceof HttpError ? error.details : null
        });
    }
};
