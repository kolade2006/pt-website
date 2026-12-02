"use strict";

/*
 * GET /api/content
 * ----------------
 * The only public read endpoint of the CMS. Returns published content only,
 * so the dashboard never exposes a draft to a visitor.
 */

const db = require("./_lib/db");
const { buildBundle } = require("./_lib/content");
const { sendJson } = require("./_lib/http");

module.exports = async function handler(req, res) {
    if (req.method !== "GET" && req.method !== "HEAD") {
        res.setHeader("Allow", "GET, HEAD");
        return sendJson(res, 405, { ok: false, message: "Method not allowed." });
    }

    if (!db.isConfigured() && !db.usingLocalStore()) {
        return sendJson(
            res,
            503,
            { ok: false, message: "Content service is not configured." },
            { "Cache-Control": "no-store" }
        );
    }

    try {
        const bundle = await buildBundle();

        return sendJson(res, 200, bundle, {
            "Cache-Control": "public, s-maxage=30, stale-while-revalidate=300"
        });
    } catch (error) {
        console.error("[content] ", error);

        return sendJson(
            res,
            503,
            { ok: false, message: "Content is temporarily unavailable." },
            { "Cache-Control": "no-store" }
        );
    }
};
