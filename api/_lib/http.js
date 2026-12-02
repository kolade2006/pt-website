"use strict";

/* Shared HTTP helpers for the serverless functions. */

class HttpError extends Error {
    constructor(statusCode, message, details) {
        super(message);
        this.name = "HttpError";
        this.statusCode = statusCode;
        this.details = details || null;
    }
}

function sendJson(res, statusCode, payload, extraHeaders) {
    res.statusCode = statusCode;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("X-Content-Type-Options", "nosniff");

    Object.keys(extraHeaders || {}).forEach(function (key) {
        res.setHeader(key, extraHeaders[key]);
    });

    res.end(JSON.stringify(payload));
}

function readRawBody(req, limitBytes) {
    const limit = limitBytes || 5 * 1024 * 1024;

    return new Promise(function (resolve, reject) {
        if (req.body) {
            if (Buffer.isBuffer(req.body)) {
                return resolve(req.body);
            }

            if (typeof req.body === "string") {
                return resolve(Buffer.from(req.body));
            }

            return resolve(Buffer.from(JSON.stringify(req.body)));
        }

        const chunks = [];
        let size = 0;

        req.on("data", function (chunk) {
            size += chunk.length;

            if (size > limit) {
                reject(new HttpError(413, "The request is too large."));
                req.destroy();
                return;
            }

            chunks.push(chunk);
        });

        req.on("end", function () {
            resolve(Buffer.concat(chunks));
        });

        req.on("error", function (error) {
            reject(new HttpError(400, "The request could not be read: " + error.message));
        });
    });
}

async function readJson(req, limitBytes) {
    const raw = await readRawBody(req, limitBytes);

    if (!raw.length) {
        return {};
    }

    try {
        return JSON.parse(raw.toString("utf8"));
    } catch (error) {
        throw new HttpError(400, "The request body is not valid JSON.");
    }
}

function parseCookies(req) {
    const header = req.headers.cookie || "";
    const cookies = {};

    header.split(";").forEach(function (part) {
        const separator = part.indexOf("=");

        if (separator === -1) {
            return;
        }

        const name = part.slice(0, separator).trim();
        const value = part.slice(separator + 1).trim();

        if (!name) {
            return;
        }

        try {
            cookies[name] = decodeURIComponent(value);
        } catch (error) {
            cookies[name] = value;
        }
    });

    return cookies;
}

function serializeCookie(name, value, options) {
    const settings = options || {};
    const parts = [name + "=" + encodeURIComponent(value)];

    parts.push("Path=" + (settings.path || "/"));

    if (settings.maxAge !== undefined) {
        parts.push("Max-Age=" + Math.floor(settings.maxAge));
    }

    if (settings.httpOnly !== false) {
        parts.push("HttpOnly");
    }

    if (settings.secure !== false) {
        parts.push("Secure");
    }

    parts.push("SameSite=" + (settings.sameSite || "Lax"));

    if (settings.domain) {
        parts.push("Domain=" + settings.domain);
    }

    return parts.join("; ");
}

function clientIp(req) {
    const forwarded = req.headers["x-forwarded-for"];

    if (typeof forwarded === "string" && forwarded.trim()) {
        return forwarded.split(",")[0].trim();
    }

    const real = req.headers["x-real-ip"];

    if (typeof real === "string" && real.trim()) {
        return real.trim();
    }

    return (req.socket && req.socket.remoteAddress) || "unknown";
}

function cleanText(value, maxLength) {
    if (value === null || value === undefined) {
        return "";
    }

    return String(value)
        .replace(/\r\n/g, "\n")
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
        .trim()
        .slice(0, maxLength || 2000);
}

function isEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value || "").trim());
}

function parseDate(value) {
    if (!value) {
        return null;
    }

    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function isSafeHexColor(value) {
    return /^#[0-9a-fA-F]{6}$/.test(String(value || ""));
}

module.exports = {
    HttpError,
    sendJson,
    readRawBody,
    readJson,
    parseCookies,
    serializeCookie,
    clientIp,
    cleanText,
    isEmail,
    parseDate,
    isSafeHexColor
};
