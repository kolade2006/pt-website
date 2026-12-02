"use strict";

/*
 * Small database layer.
 * ---------------------
 * In production this talks to Supabase over its REST API with the
 * service_role key. Nothing else in the project needs an npm dependency.
 *
 * When SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are missing outside
 * production, a file-backed store is used instead (.dev/cms-db.json) so the
 * dashboard can be developed and tested locally without a cloud project.
 * The fallback refuses to run on Vercel.
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.resolve(__dirname, "..", "..");
const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const IS_DEPLOYED = Boolean(process.env.VERCEL) || process.env.NODE_ENV === "production";
const DEV_STORE = path.join(ROOT, ".dev", "cms-db.json");

/*
 * Mirrors the SQL defaults so the local development store behaves like
 * Supabase. Only used when there is no database connection.
 */
const LOCAL_DEFAULTS = {
    site_settings: {
        church_name: "Praise Tabernacle",
        tagline: "",
        address_line1: "",
        address_line2: "",
        phone: "",
        whatsapp: "",
        email: "",
        office_hours: "",
        about_intro: "",
        about_history: "",
        vision: "",
        mission: "",
        scripture_verse: "",
        scripture_reference: "",
        logo_url: "",
        giving_note: "",
        youtube_url: "",
        instagram_url: "",
        facebook_url: ""
    },
    pastors: { role: "", photo_url: "", bio: "", sort_order: 0, status: "published" },
    services: { day_label: "", time_label: "", description: "", note: "", sort_order: 0, status: "published" },
    events: {
        description: "",
        starts_at: null,
        ends_at: null,
        all_day: false,
        venue: "",
        poster_url: "",
        is_featured: false,
        sort_order: 0,
        status: "draft"
    },
    carousel_slides: {
        title: "",
        subtitle: "",
        alt_text: "",
        cta_label: "",
        cta_url: "",
        sort_order: 0,
        status: "draft"
    },
    media: {
        description: "",
        youtube_url: "",
        youtube_id: "",
        thumbnail_url: "",
        category: "service",
        published_on: null,
        sort_order: 0,
        status: "draft"
    },
    announcements: {
        body: "",
        starts_at: null,
        expires_at: null,
        is_pinned: false,
        sort_order: 0,
        status: "draft"
    },
    faq_categories: { sort_order: 0, status: "published" },
    faqs: { category_id: null, sort_order: 0, status: "published" },
    gallery_images: { caption: "", category: "church-life", taken_on: null, sort_order: 0, status: "draft" },
    giving_accounts: { sort_order: 0, status: "draft" },
    house_fellowships: { address: "", leader: "", phone: "", is_online: false, notes: "", sort_order: 0, status: "published" },
    admin_users: {
        name: "",
        role: "editor",
        must_change_password: false,
        is_active: true,
        failed_attempts: 0,
        locked_until: null,
        last_login_at: null
    },
    admin_sessions: { csrf_token: "", ip: "", user_agent: "", revoked_at: null },
    content_version: { version: 1 }
};

class DatabaseError extends Error {
    constructor(message, statusCode) {
        super(message);
        this.name = "DatabaseError";
        this.statusCode = statusCode || 500;
    }
}

function isConfigured() {
    return Boolean(SUPABASE_URL && SUPABASE_KEY);
}

function usingLocalStore() {
    return !isConfigured() && !IS_DEPLOYED;
}

function assertConfigured() {
    if (!isConfigured() && IS_DEPLOYED) {
        throw new DatabaseError(
            "The database is not configured. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to the deployment environment.",
            503
        );
    }
}

/* ------------------------------------------------------------------ */
/* Local development store                                             */
/* ------------------------------------------------------------------ */

function readStore() {
    try {
        const raw = fs.readFileSync(DEV_STORE, "utf8");
        const parsed = JSON.parse(raw);

        if (parsed && typeof parsed === "object" && parsed.tables) {
            return parsed;
        }
    } catch (error) {
        if (error.code !== "ENOENT") {
            console.error("[db] could not read local store:", error.message);
        }
    }

    return { tables: {} };
}

function writeStore(store) {
    fs.mkdirSync(path.dirname(DEV_STORE), { recursive: true });
    fs.writeFileSync(DEV_STORE, JSON.stringify(store, null, 2));
}

function tableRows(store, table) {
    if (!Array.isArray(store.tables[table])) {
        store.tables[table] = [];
    }

    return store.tables[table];
}

function localMatches(row, filters) {
    return filters.every(function (filter) {
        const column = filter[0];
        const operator = filter[1];
        const value = filter[2];
        const current = row[column];

        switch (operator) {
            case "eq":
                return String(current) === String(value);
            case "neq":
                return String(current) !== String(value);
            case "in":
                return Array.isArray(value) && value.map(String).includes(String(current));
            case "is":
                if (value === null || value === "null") {
                    return current === null || current === undefined;
                }
                return current === value;
            case "lte":
                return current !== null && current !== undefined && new Date(current) <= new Date(value);
            case "gte":
                return current !== null && current !== undefined && new Date(current) >= new Date(value);
            case "like":
                return String(current || "").toLowerCase().includes(String(value).toLowerCase());
            case "ilike":
                return String(current || "").toLowerCase().includes(String(value).toLowerCase());
            default:
                return false;
        }
    });
}

function localSort(rows, order) {
    if (!order) {
        return rows;
    }

    const parts = order.split(",").map(function (piece) {
        const [column, direction] = piece.trim().split(".");
        return { column, descending: direction === "desc" };
    });

    return rows.slice().sort(function (a, b) {
        for (const part of parts) {
            const left = a[part.column];
            const right = b[part.column];

            if (left === right) {
                continue;
            }

            if (left === null || left === undefined) {
                return 1;
            }

            if (right === null || right === undefined) {
                return -1;
            }

            const leftValue = typeof left === "number" ? left : String(left);
            const rightValue = typeof right === "number" ? right : String(right);

            if (leftValue < rightValue) {
                return part.descending ? 1 : -1;
            }

            if (leftValue > rightValue) {
                return part.descending ? -1 : 1;
            }
        }

        return 0;
    });
}

function localSelect(table, options) {
    const store = readStore();
    let rows = tableRows(store, table).filter(function (row) {
        return localMatches(row, options.filters);
    });

    rows = localSort(rows, options.order);

    const offset = options.offset || 0;
    const limit = options.limit || rows.length;

    return rows.slice(offset, offset + limit).map(function (row) {
        return { ...row };
    });
}

function localInsert(table, rows) {
    const store = readStore();
    const target = tableRows(store, table);
    const now = new Date().toISOString();
    const defaults = LOCAL_DEFAULTS[table] || {};
    const created = rows.map(function (row) {
        return {
            id: row.id || crypto.randomUUID(),
            ...defaults,
            created_at: row.created_at || now,
            updated_at: row.updated_at || now,
            ...row
        };
    });

    target.push(...created);
    writeStore(store);

    return created.map(function (row) {
        return { ...row };
    });
}

function localUpdate(table, patch, filters) {
    const store = readStore();
    const target = tableRows(store, table);
    const updated = [];

    target.forEach(function (row, index) {
        if (!localMatches(row, filters)) {
            return;
        }

        const next = { ...row, ...patch, updated_at: patch.updated_at || new Date().toISOString() };
        target[index] = next;
        updated.push({ ...next });
    });

    writeStore(store);

    return updated;
}

function localRemove(table, filters) {
    const store = readStore();
    const target = tableRows(store, table);
    const kept = [];
    const removed = [];

    target.forEach(function (row) {
        if (localMatches(row, filters)) {
            removed.push({ ...row });
        } else {
            kept.push(row);
        }
    });

    store.tables[table] = kept;
    writeStore(store);

    return removed;
}

/* ------------------------------------------------------------------ */
/* Supabase REST                                                       */
/* ------------------------------------------------------------------ */

function supabaseHeaders(extra) {
    return {
        apikey: SUPABASE_KEY,
        Authorization: "Bearer " + SUPABASE_KEY,
        "Content-Type": "application/json",
        ...(extra || {})
    };
}

function buildQuery(options) {
    const params = new URLSearchParams();

    params.set("select", options.columns || "*");

    options.filters.forEach(function (filter) {
        const column = filter[0];
        const operator = filter[1];
        const value = filter[2];

        if (operator === "in") {
            params.set(column, "in.(" + (value || []).map(String).join(",") + ")");
        } else if (operator === "is") {
            params.set(column, "is." + (value === null ? "null" : value));
        } else {
            params.set(column, operator + "." + value);
        }
    });

    if (options.order) {
        params.set("order", options.order);
    }

    if (options.limit) {
        params.set("limit", String(options.limit));
    }

    if (options.offset) {
        params.set("offset", String(options.offset));
    }

    return params.toString();
}

async function supabaseRequest(table, options) {
    assertConfigured();

    const query = buildQuery(options);
    const url = SUPABASE_URL + "/rest/v1/" + table + (query ? "?" + query : "");
    const response = await fetch(url, {
        method: options.method || "GET",
        headers: supabaseHeaders(options.prefer ? { Prefer: options.prefer } : undefined),
        body: options.body ? JSON.stringify(options.body) : undefined
    });

    const text = await response.text();
    let data = null;

    if (text) {
        try {
            data = JSON.parse(text);
        } catch (error) {
            data = null;
        }
    }

    if (!response.ok) {
        const message =
            (data && (data.message || data.hint || data.details)) ||
            "Database request failed (" + response.status + ").";

        throw new DatabaseError(message, response.status);
    }

    return data;
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

async function select(table, options) {
    const settings = {
        columns: "*",
        filters: [],
        order: "",
        limit: 0,
        offset: 0,
        ...(options || {})
    };

    if (usingLocalStore()) {
        return localSelect(table, settings);
    }

    return (await supabaseRequest(table, { ...settings, method: "GET" })) || [];
}

async function insert(table, rows) {
    const list = Array.isArray(rows) ? rows : [rows];

    if (usingLocalStore()) {
        return localInsert(table, list);
    }

    // PostgREST requires every object in a bulk insert to have exactly the
    // same keys. Rows that omit an optional field (for example a service with
    // no note) would otherwise fail the whole batch, so fill the gaps with
    // null and let the database defaults apply where relevant.
    const keys = [];

    list.forEach(function (row) {
        Object.keys(row || {}).forEach(function (key) {
            if (keys.indexOf(key) === -1) {
                keys.push(key);
            }
        });
    });

    const normalized = list.map(function (row) {
        const next = {};

        keys.forEach(function (key) {
            next[key] =
                row && Object.prototype.hasOwnProperty.call(row, key)
                    ? row[key]
                    : null;
        });

        return next;
    });

    return (
        (await supabaseRequest(table, {
            method: "POST",
            filters: [],
            body: normalized,
            prefer: "return=representation"
        })) || []
    );
}

async function update(table, patch, filters) {
    if (usingLocalStore()) {
        return localUpdate(table, patch, filters || []);
    }

    return (
        (await supabaseRequest(table, {
            method: "PATCH",
            filters: filters || [],
            body: patch,
            prefer: "return=representation"
        })) || []
    );
}

async function remove(table, filters) {
    if (usingLocalStore()) {
        return localRemove(table, filters || []);
    }

    return (
        (await supabaseRequest(table, {
            method: "DELETE",
            filters: filters || [],
            prefer: "return=representation"
        })) || []
    );
}

async function findOne(table, filters) {
    const rows = await select(table, { filters, limit: 1 });
    return rows[0] || null;
}

async function upsert(table, rows, conflictColumn) {
    assertConfigured();

    const list = Array.isArray(rows) ? rows : [rows];
    const onConflict = conflictColumn ? "?on_conflict=" + encodeURIComponent(conflictColumn) : "";

    return (
        (await supabaseRequest(table, {
            method: "POST",
            filters: [],
            body: list,
            prefer: "return=representation,resolution=merge-duplicates"
        })) || []
    );
}

/* ------------------------------------------------------------------ */
/* Helpers used by the CMS                                             */
/* ------------------------------------------------------------------ */

async function nextVersion() {
    const rows = await select("content_version", { filters: [["id", "eq", 1]], limit: 1 });
    const current = rows[0];

    if (!current) {
        if (usingLocalStore()) {
            await insert("content_version", { id: 1, version: 2 });
        }
        return 2;
    }

    const version = Number(current.version || 1) + 1;
    await update("content_version", { version, updated_at: new Date().toISOString() }, [["id", "eq", 1]]);
    return version;
}

async function currentVersion() {
    try {
        const rows = await select("content_version", { filters: [["id", "eq", 1]], limit: 1 });
        return Number((rows[0] && rows[0].version) || 1);
    } catch (error) {
        return 1;
    }
}

async function storeFile(bucket, objectPath, buffer, contentType) {
    assertConfigured();

    const url = SUPABASE_URL + "/storage/v1/object/" + bucket + "/" + objectPath;
    const response = await fetch(url, {
        method: "POST",
        headers: {
            apikey: SUPABASE_KEY,
            Authorization: "Bearer " + SUPABASE_KEY,
            "Content-Type": contentType,
            "x-upsert": "false",
            "cache-control": "public, max-age=31536000, immutable"
        },
        body: buffer
    });

    if (!response.ok) {
        const text = await response.text();
        throw new DatabaseError("Upload failed (" + response.status + "). " + text.slice(0, 160), 502);
    }

    return SUPABASE_URL + "/storage/v1/object/public/" + bucket + "/" + objectPath;
}

module.exports = {
    DatabaseError,
    isConfigured,
    usingLocalStore,
    assertConfigured,
    select,
    insert,
    update,
    remove,
    findOne,
    upsert,
    nextVersion,
    currentVersion,
    storeFile,
    SUPABASE_URL,
    ROOT
};
