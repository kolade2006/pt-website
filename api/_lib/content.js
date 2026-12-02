"use strict";

/*
 * Builds the public content bundle.
 * Only published rows ever leave this module. Draft and archived records stay
 * inside the dashboard.
 */

const db = require("./db");

const PUBLIC_SETTING_FIELDS = [
    "church_name",
    "tagline",
    "address_line1",
    "address_line2",
    "phone",
    "whatsapp",
    "email",
    "office_hours",
    "about_intro",
    "about_history",
    "vision",
    "mission",
    "scripture_verse",
    "scripture_reference",
    "logo_url",
    "giving_note",
    "youtube_url",
    "instagram_url",
    "facebook_url",
    "updated_at"
];

function pick(source, fields) {
    const output = {};

    if (!source) {
        return output;
    }

    fields.forEach(function (field) {
        if (source[field] !== undefined) {
            output[field] = source[field];
        }
    });

    return output;
}

function published(filters) {
    return [["status", "eq", "published"]].concat(filters || []);
}

// Older records may store paths such as "./assets/...". Public pages live at
// the site root, so make every media path root-absolute.
function normalizeMediaPaths(row) {
    const output = { ...row };

    Object.keys(output).forEach(function (key) {
        if (typeof output[key] === "string" && output[key].indexOf("./") === 0) {
            output[key] = output[key].slice(1);
        }
    });

    return output;
}

async function safeSelect(table, options) {
    try {
        return await db.select(table, options);
    } catch (error) {
        console.error("[content] " + table + " unavailable:", error.message);
        return [];
    }
}

async function buildBundle() {
    const [
        settingsRows,
        pastors,
        services,
        events,
        slides,
        media,
        announcements,
        categories,
        faqs,
        giving,
        fellowships,
        gallery,
        version
    ] = await Promise.all([
        safeSelect("site_settings", { filters: [["id", "eq", 1]], limit: 1 }),
        safeSelect("pastors", { filters: published(), order: "sort_order.asc" }),
        safeSelect("services", { filters: published(), order: "sort_order.asc" }),
        safeSelect("events", { filters: published(), order: "starts_at.asc" }),
        safeSelect("carousel_slides", { filters: published(), order: "sort_order.asc" }),
        safeSelect("media", { filters: published(), order: "published_on.desc,created_at.desc" }),
        safeSelect("announcements", { filters: published(), order: "is_pinned.desc,sort_order.asc,created_at.desc" }),
        safeSelect("faq_categories", { filters: published(), order: "sort_order.asc" }),
        safeSelect("faqs", { filters: published(), order: "sort_order.asc" }),
        safeSelect("giving_accounts", { filters: published(), order: "sort_order.asc" }),
        safeSelect("house_fellowships", { filters: published(), order: "sort_order.asc" }),
        safeSelect("gallery_images", { filters: published(), order: "sort_order.asc" }),
        db.currentVersion()
    ]);

    const now = Date.now();

    const activeAnnouncements = announcements.filter(function (item) {
        const starts = item.starts_at ? new Date(item.starts_at).getTime() : 0;
        const ends = item.expires_at ? new Date(item.expires_at).getTime() : Infinity;
        return starts <= now && ends >= now;
    });

    const categoryNames = {};
    categories.forEach(function (category) {
        categoryNames[category.id] = category.name;
    });

    return {
        version,
        generatedAt: new Date().toISOString(),
        settings: normalizeMediaPaths(pick(settingsRows[0], PUBLIC_SETTING_FIELDS)),
        pastors: pastors.map(normalizeMediaPaths),
        services: services.map(function (service) {
            return pick(service, [
                "id",
                "name",
                "category",
                "day_label",
                "time_label",
                "description",
                "note",
                "sort_order"
            ]);
        }),
        events: events.map(normalizeMediaPaths),
        slides: slides.map(normalizeMediaPaths),
        media: media.map(normalizeMediaPaths),
        announcements: activeAnnouncements.map(function (item) {
            return pick(item, ["id", "title", "body", "starts_at", "expires_at", "is_pinned", "sort_order"]);
        }),
        faqCategories: categories.map(function (category) {
            return pick(category, ["id", "name", "sort_order"]);
        }),
        faqs: faqs.map(function (faq) {
            return {
                ...pick(faq, ["id", "question", "answer", "category_id", "sort_order"]),
                category: categoryNames[faq.category_id] || ""
            };
        }),
        giving: giving.map(function (account) {
            return pick(account, [
                "id",
                "purpose",
                "bank_name",
                "account_name",
                "account_number",
                "sort_order"
            ]);
        }),
        fellowships,
        gallery: gallery.map(normalizeMediaPaths)
    };
}

module.exports = { buildBundle, PUBLIC_SETTING_FIELDS };
