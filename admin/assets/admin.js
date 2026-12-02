/* =========================================================
   PRAISE TABERNACLE - ADMIN DASHBOARD
   Plain JavaScript. No build step, no dependencies.
   ========================================================= */

(function () {
    "use strict";

    /* =====================================================
       SMALL HELPERS
       ===================================================== */

    const $ = function (selector, root) {
        return (root || document).querySelector(selector);
    };

    const $$ = function (selector, root) {
        return Array.from((root || document).querySelectorAll(selector));
    };

    function esc(value) {
        return String(value === null || value === undefined ? "" : value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function nl2br(value) {
        return esc(value).replace(/\n/g, "<br>");
    }

    // The dashboard may be served from admin.example.org. Preview links must
    // always point at the public website, not back at the dashboard host.
    function publicOrigin() {
        if (location.hostname.indexOf("admin.") === 0) {
            return location.protocol + "//" + location.hostname.replace(/^admin\./, "");
        }

        return "";
    }

    function publicUrl(path) {
        return publicOrigin() + "/" + String(path || "").replace(/^\//, "");
    }

    // Legacy records may store "./assets/..."; the dashboard lives at /admin,
    // so normalise media paths to the site root before rendering.
    function normalizeRow(row) {
        Object.keys(row || {}).forEach(function (key) {
            if (typeof row[key] === "string" && row[key].indexOf("./") === 0) {
                row[key] = row[key].slice(1);
            }
        });

        return row;
    }

    function icon(name, size) {
        return (
            '<svg width="' +
            (size || 18) +
            '" height="' +
            (size || 18) +
            '" aria-hidden="true"><use href="#i-' +
            name +
            '"></use></svg>'
        );
    }

    function debounce(fn, wait) {
        let timer = null;

        return function () {
            const args = arguments;
            window.clearTimeout(timer);
            timer = window.setTimeout(function () {
                fn.apply(null, args);
            }, wait);
        };
    }

    const LAGOS = "Africa/Lagos";

    function formatDate(value, withTime) {
        if (!value) {
            return "";
        }

        const date = new Date(value);

        if (Number.isNaN(date.getTime())) {
            return "";
        }

        const dateText = new Intl.DateTimeFormat("en-GB", {
            day: "numeric",
            month: "short",
            year: "numeric",
            timeZone: LAGOS
        }).format(date);

        if (!withTime) {
            return dateText;
        }

        const timeText = new Intl.DateTimeFormat("en-GB", {
            hour: "numeric",
            minute: "2-digit",
            hour12: true,
            timeZone: LAGOS
        }).format(date);

        return dateText + ", " + timeText;
    }

    function eventDateLabel(row) {
        if (!row.starts_at) {
            return "No date set";
        }

        return formatDate(row.starts_at, !row.all_day);
    }

    function inputDateValue(value) {
        if (!value) {
            return "";
        }

        const date = new Date(value);

        if (Number.isNaN(date.getTime())) {
            return "";
        }

        const parts = new Intl.DateTimeFormat("en-GB", {
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
            timeZone: LAGOS
        }).formatToParts(date);

        const get = function (type) {
            const part = parts.find(function (item) {
                return item.type === type;
            });
            return part ? part.value : "00";
        };

        const hour = get("hour") === "24" ? "00" : get("hour");

        return get("year") + "-" + get("month") + "-" + get("day") + "T" + hour + ":" + get("minute");
    }

    function relativeTime(value) {
        if (!value) {
            return "";
        }

        const diff = Date.now() - new Date(value).getTime();

        if (Number.isNaN(diff)) {
            return "";
        }

        const minutes = Math.round(diff / 60000);

        if (minutes < 1) return "just now";
        if (minutes < 60) return minutes + " min ago";

        const hours = Math.round(minutes / 60);

        if (hours < 24) return hours + " hr ago";

        const days = Math.round(hours / 24);

        if (days < 30) return days + " day" + (days === 1 ? "" : "s") + " ago";

        return formatDate(value);
    }

    function initials(name) {
        return String(name || "PT")
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map(function (part) {
                return part[0].toUpperCase();
            })
            .join("");
    }

    function statusPill(status) {
        const value = status || "draft";
        return '<span class="status status-' + esc(value) + '">' + esc(value) + "</span>";
    }

    /* =====================================================
       API
       ===================================================== */

    const state = {
        admin: null,
        csrf: "",
        database: "",
        route: "dashboard",
        overview: null,
        counts: {}
    };

    class ApiError extends Error {
        constructor(message, status, details) {
            super(message);
            this.status = status;
            this.details = details;
        }
    }

    async function api(path, options) {
        const settings = options || {};
        const method = settings.method || "GET";
        const headers = { Accept: "application/json" };

        if (settings.body !== undefined) {
            headers["Content-Type"] = "application/json";
        }

        if (method !== "GET" && state.csrf) {
            headers["X-CSRF-Token"] = state.csrf;
        }

        let response;

        try {
            response = await fetch("/api/admin" + path, {
                method: method,
                headers: headers,
                credentials: "same-origin",
                body: settings.body === undefined ? undefined : JSON.stringify(settings.body),
                cache: "no-store"
            });
        } catch (error) {
            throw new ApiError("The server could not be reached. Check your connection and try again.", 0);
        }

        let data = {};

        try {
            data = await response.json();
        } catch (error) {
            data = {};
        }

        if (!response.ok) {
            if (response.status === 401 && !settings.quiet) {
                handleExpiredSession();
            }

            throw new ApiError(
                data.message || "The request failed. Please try again.",
                response.status,
                data.details
            );
        }

        return data;
    }

    function handleExpiredSession() {
        state.admin = null;
        state.csrf = "";
        $("#app").hidden = true;
        closeAllModals();
        showLogin("Your session has ended. Please sign in again.");
    }

    /* =====================================================
       TOASTS
       ===================================================== */

    function toast(message, type, detail) {
        const root = $("#toasts");
        const node = document.createElement("div");
        const kind = type === "error" ? "error" : type === "info" ? "info" : "success";

        node.className = "toast " + kind;
        node.innerHTML =
            icon(kind === "error" ? "alert" : kind === "info" ? "info" : "check") +
            "<div><strong>" +
            esc(message) +
            "</strong>" +
            (detail ? "<p>" + esc(detail) + "</p>" : "") +
            '</div><button class="close" type="button" aria-label="Dismiss">&times;</button>';

        node.querySelector(".close").addEventListener("click", function () {
            node.remove();
        });

        root.appendChild(node);

        window.setTimeout(function () {
            node.remove();
        }, kind === "error" ? 8000 : 4500);
    }

    /* =====================================================
       MODAL
       ===================================================== */

    const modalLayers = [];

    function openModal(options) {
        const root = $("#modal-root");
        const layer = document.createElement("div");
        const size = options.size ? " modal-" + options.size : "";

        layer.className = "modal-layer";
        layer.style.zIndex = String(100 + modalLayers.length * 2);
        layer.innerHTML =
            '<div class="modal-backdrop" data-close></div>' +
            '<div class="modal' +
            size +
            '" role="dialog" aria-modal="true" aria-labelledby="modal-title">' +
            '<div class="modal-head">' +
            '<div><h3 id="modal-title">' +
            esc(options.title) +
            "</h3>" +
            (options.subtitle ? "<p>" + esc(options.subtitle) + "</p>" : "") +
            "</div>" +
            '<button class="icon-button" type="button" data-close aria-label="Close">' +
            icon("close") +
            "</button>" +
            "</div>" +
            '<div class="modal-body">' +
            (options.body || "") +
            "</div>" +
            (options.footer === null
                ? ""
                : '<div class="modal-foot">' + (options.footer || "") + "</div>") +
            "</div>";

        root.appendChild(layer);
        modalLayers.push(layer);
        document.body.classList.add("is-locked");

        layer._onClose = options.onClose || null;

        layer.querySelectorAll("[data-close]").forEach(function (node) {
            node.addEventListener("click", function () {
                closeLayer(layer);
            });
        });

        const panel = layer.querySelector(".modal");
        const focusable = panel.querySelector(
            "input, select, textarea, button:not([data-close]), a[href]"
        );

        if (focusable) {
            window.setTimeout(function () {
                if (layer.parentNode) {
                    focusable.focus();
                }
            }, 30);
        }

        function onKey(event) {
            if (modalLayers[modalLayers.length - 1] !== layer) {
                return;
            }

            if (event.key === "Escape" && options.dismissible !== false) {
                closeLayer(layer);
            }

            if (event.key === "Tab") {
                const items = $$(
                    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])',
                    panel
                ).filter(function (item) {
                    return item.offsetParent !== null;
                });

                if (!items.length) {
                    return;
                }

                const first = items[0];
                const last = items[items.length - 1];

                if (event.shiftKey && document.activeElement === first) {
                    event.preventDefault();
                    last.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                    event.preventDefault();
                    first.focus();
                }
            }
        }

        document.addEventListener("keydown", onKey);
        layer._cleanup = function () {
            document.removeEventListener("keydown", onKey);
        };

        if (options.onMount) {
            options.onMount(panel);
        }

        return panel;
    }

    function closeLayer(layer, immediate) {
        if (!layer || !layer.parentNode) {
            return;
        }

        const index = modalLayers.indexOf(layer);

        if (index !== -1) {
            modalLayers.splice(index, 1);
        }

        if (layer._cleanup) {
            layer._cleanup();
        }

        const onClose = layer._onClose;
        layer.remove();

        if (!modalLayers.length) {
            document.body.classList.remove("is-locked");
        }

        if (!immediate && !modalLayers.length) {
            const main = $("#view");

            if (main) {
                main.focus({ preventScroll: true });
            }
        }

        if (onClose) {
            onClose();
        }
    }

    function closeModal(immediate) {
        closeLayer(modalLayers[modalLayers.length - 1], immediate);
    }

    function closeAllModals() {
        modalLayers.slice().reverse().forEach(function (layer) {
            closeLayer(layer, true);
        });
    }

    function confirmAction(options) {
        return new Promise(function (resolve) {
            let settled = false;

            function finish(result) {
                if (settled) {
                    return;
                }

                settled = true;
                closeLayer(panel.parentNode);
                resolve(result);
            }

            const panel = openModal({
                title: options.title,
                subtitle: options.subtitle || "",
                size: "sm",
                onClose: function () {
                    if (!settled) {
                        settled = true;
                        resolve(false);
                    }
                },
                body:
                    '<p style="font-size:14px;color:#4B5563">' +
                    esc(options.message) +
                    "</p>" +
                    (options.note
                        ? '<div class="alert alert-info" style="margin-top:14px;margin-bottom:0">' +
                          icon("info") +
                          "<span>" +
                          esc(options.note) +
                          "</span></div>"
                        : ""),
                footer:
                    '<button class="button button-ghost" type="button" data-cancel>Cancel</button>' +
                    '<button class="button ' +
                    (options.danger === false ? "button-primary" : "button-danger") +
                    '" type="button" data-confirm>' +
                    esc(options.confirmLabel || "Delete") +
                    "</button>"
            });

            panel.querySelector("[data-confirm]").addEventListener("click", function () {
                finish(true);
            });
            panel.querySelector("[data-cancel]").addEventListener("click", function () {
                finish(false);
            });
        });
    }

    /* =====================================================
       RESOURCE DEFINITIONS
       ===================================================== */

    const STATUS_OPTIONS = [
        { value: "draft", label: "Draft - only visible in the dashboard" },
        { value: "published", label: "Published - live on the website" },
        { value: "archived", label: "Archived - hidden, kept for records" }
    ];

    const RESOURCES = {
        events: {
            title: "Events",
            singular: "Event",
            subtitle: "Church events, outreaches and special programmes.",
            route: "events",
            fields: [
                { name: "title", label: "Event title", type: "text", required: true, full: true },
                { name: "description", label: "Description", type: "textarea", full: true, max: 4000 },
                { name: "starts_at", label: "Starts", type: "datetime" },
                { name: "ends_at", label: "Ends", type: "datetime" },
                { name: "all_day", label: "All-day event", type: "checkbox", help: "Shows the date without a time." },
                { name: "venue", label: "Venue", type: "text", max: 200 },
                { name: "poster_url", label: "Event poster", type: "image", folder: "events", full: true },
                { name: "is_featured", label: "Feature this event", type: "checkbox", help: "Featured events are shown first where space allows." },
                { name: "status", label: "Status", type: "status" }
            ],
            columns: [
                {
                    label: "Event",
                    render: function (row) {
                        return (
                            '<div class="cell-title">' +
                            (row.poster_url
                                ? '<img class="cell-thumb" src="' + esc(row.poster_url) + '" alt="">'
                                : '<span class="cell-thumb placeholder">No<br>poster</span>') +
                            "<div><strong>" +
                            esc(row.title) +
                            "</strong><span>" +
                            esc(row.venue || "Venue not set") +
                            "</span></div></div>"
                        );
                    }
                },
                { label: "Date", render: function (row) { return esc(eventDateLabel(row)); } },
                { label: "Status", render: function (row) { return statusPill(row.status); } }
            ],
            preview: true,
            publicUrl: "watch-events.html#upcoming-events"
        },

        slides: {
            title: "Homepage Carousel",
            singular: "Slide",
            subtitle: "The posters at the top of the homepage.",
            route: "slides",
            fields: [
                { name: "title", label: "Slide title", type: "text", max: 160, help: "Used in the dashboard and for accessibility." },
                { name: "subtitle", label: "Caption", type: "text", max: 240 },
                { name: "image_url", label: "Poster image", type: "image", folder: "slides", full: true, required: true },
                { name: "alt_text", label: "Image description", type: "text", max: 240, full: true, help: "Describe the poster for visitors using a screen reader." },
                { name: "cta_label", label: "Button label (optional)", type: "text", max: 60 },
                { name: "cta_url", label: "Button link (optional)", type: "url" },
                { name: "status", label: "Status", type: "status" }
            ],
            visual: true,
            preview: true,
            publicUrl: "/"
        },

        media: {
            title: "Sermons & Media",
            singular: "Sermon",
            subtitle: "Messages shown in the Catch Up gallery and the homepage video card.",
            route: "media",
            fields: [
                { name: "youtube_url", label: "YouTube link", type: "youtube", full: true },
                { name: "youtube_id", type: "hidden" },
                { name: "title", label: "Sermon title", type: "text", required: true, full: true, max: 200 },
                { name: "description", label: "Description", type: "textarea", full: true },
                { name: "category", label: "Category", type: "select", options: [
                    { value: "service", label: "Sunday service" },
                    { value: "digging-deep", label: "Digging Deep" },
                    { value: "faith-clinic", label: "Faith Clinic" },
                    { value: "special", label: "Special service" },
                    { value: "other", label: "Other" }
                ] },
                { name: "published_on", label: "Date preached", type: "date" },
                { name: "thumbnail_url", label: "Thumbnail", type: "image", folder: "media", full: true, help: "Filled automatically from YouTube when you paste a link." },
                { name: "status", label: "Status", type: "status" }
            ],
            columns: [
                {
                    label: "Sermon",
                    render: function (row) {
                        const thumb =
                            row.thumbnail_url ||
                            (row.youtube_id ? "https://i.ytimg.com/vi/" + row.youtube_id + "/hqdefault.jpg" : "");

                        return (
                            '<div class="cell-title">' +
                            (thumb
                                ? '<img class="cell-thumb" src="' + esc(thumb) + '" alt="">'
                                : '<span class="cell-thumb placeholder">No<br>image</span>') +
                            "<div><strong>" +
                            esc(row.title) +
                            "</strong><span>" +
                            esc(row.category || "service") +
                            "</span></div></div>"
                        );
                    }
                },
                { label: "Date", render: function (row) { return esc(row.published_on ? formatDate(row.published_on) : "-"); } },
                { label: "Status", render: function (row) { return statusPill(row.status); } }
            ],
            preview: true,
            publicUrl: "watch-events.html#catch-up"
        },

        announcements: {
            title: "Announcements",
            singular: "Announcement",
            subtitle: "Short notices shown in a band on the homepage while they are active.",
            route: "announcements",
            fields: [
                { name: "title", label: "Title", type: "text", required: true, full: true },
                { name: "body", label: "Message", type: "textarea", required: true, full: true, max: 2000 },
                { name: "starts_at", label: "Show from", type: "datetime" },
                { name: "expires_at", label: "Hide after", type: "datetime" },
                { name: "is_pinned", label: "Pin to the top", type: "checkbox" },
                { name: "status", label: "Status", type: "status" }
            ],
            columns: [
                {
                    label: "Announcement",
                    render: function (row) {
                        return (
                            "<div><strong style=\"font-weight:600\">" +
                            esc(row.title) +
                            '</strong><span style="display:block;font-size:11.5px;color:#6B7280;max-width:420px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' +
                            esc(row.body) +
                            "</span></div>"
                        );
                    }
                },
                {
                    label: "Visible",
                    render: function (row) {
                        const from = row.starts_at ? formatDate(row.starts_at) : "Immediately";
                        const to = row.expires_at ? formatDate(row.expires_at) : "No end date";
                        return esc(from + " \u2192 " + to);
                    }
                },
                { label: "Status", render: function (row) { return statusPill(row.status); } }
            ],
            publicUrl: "/"
        },

        faqs: {
            title: "FAQ",
            singular: "Question",
            subtitle: "Questions and answers shown on the FAQ page.",
            route: "faqs",
            fields: [
                { name: "question", label: "Question", type: "text", required: true, full: true, max: 240 },
                { name: "answer", label: "Answer", type: "textarea", required: true, full: true, max: 4000 },
                { name: "category_id", label: "Category", type: "select", optionsSource: "faqCategories", allowEmpty: true },
                { name: "status", label: "Status", type: "status" }
            ],
            columns: [
                {
                    label: "Question",
                    render: function (row) {
                        return (
                            "<div><strong style=\"font-weight:600;display:block;max-width:460px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap\">" +
                            esc(row.question) +
                            "</strong></div>"
                        );
                    }
                },
                {
                    label: "Category",
                    render: function (row) {
                        return esc(row.category_name || "-");
                    }
                },
                { label: "Status", render: function (row) { return statusPill(row.status); } }
            ],
            extraPanel: "faqCategories"
        },

        services: {
            title: "Service Schedules",
            singular: "Service",
            subtitle: "Sunday, weekday and special services on the homepage and Watch page.",
            route: "services",
            fields: [
                { name: "name", label: "Service name", type: "text", required: true, full: true, max: 120 },
                { name: "category", label: "Schedule", type: "select", required: true, options: [
                    { value: "sunday", label: "Sunday" },
                    { value: "weekday", label: "Weekday" },
                    { value: "special", label: "Special service" }
                ] },
                { name: "day_label", label: "Day", type: "text", max: 80, help: "For example: Sunday, Tuesday, 1st Sunday." },
                { name: "time_label", label: "Time", type: "text", max: 80, help: "For example: 8:00am \u2013 9:00am." },
                { name: "description", label: "Short description", type: "text", full: true, max: 400 },
                { name: "note", label: "Note under the column", type: "text", full: true, max: 400 },
                { name: "status", label: "Status", type: "status" }
            ],
            columns: [
                {
                    label: "Service",
                    render: function (row) {
                        return (
                            "<div><strong style=\"font-weight:600;display:block\">" +
                            esc(row.name) +
                            '</strong><span style="font-size:11.5px;color:#6B7280">' +
                            esc(row.description || "") +
                            "</span></div>"
                        );
                    }
                },
                {
                    label: "Schedule",
                    render: function (row) {
                        return esc((row.day_label || "") + (row.time_label ? " \u00b7 " + row.time_label : ""));
                    }
                },
                {
                    label: "Column",
                    render: function (row) {
                        const labels = { sunday: "Sunday", weekday: "Weekdays", special: "Special" };
                        return '<span class="badge-soft">' + esc(labels[row.category] || row.category) + "</span>";
                    }
                },
                { label: "Status", render: function (row) { return statusPill(row.status); } }
            ]
        },

        pastors: {
            title: "Pastoral Leadership",
            singular: "Pastor",
            subtitle: "The leadership profiles shown on the About page.",
            route: "pastors",
            fields: [
                { name: "name", label: "Full name", type: "text", required: true, max: 120 },
                { name: "role", label: "Role", type: "text", max: 120, help: "For example: Pastor in Charge." },
                { name: "photo_url", label: "Photograph", type: "image", folder: "pastors", full: true },
                { name: "bio", label: "Short biography (optional)", type: "textarea", full: true },
                { name: "status", label: "Status", type: "status" }
            ],
            columns: [
                {
                    label: "Pastor",
                    render: function (row) {
                        return (
                            '<div class="cell-title">' +
                            (row.photo_url
                                ? '<img class="cell-thumb" src="' + esc(row.photo_url) + '?v=' + Date.now() + '" alt="">'
                                : '<span class="cell-thumb placeholder">Photo<br>needed</span>') +
                            "<div><strong>" +
                            esc(row.name) +
                            "</strong><span>" +
                            esc(row.role || "") +
                            "</span></div></div>"
                        );
                    }
                },
                { label: "Order", render: function (row) { return esc(row.sort_order); } },
                { label: "Status", render: function (row) { return statusPill(row.status); } }
            ],
            publicUrl: "about.html#pastors"
        },

        giving: {
            title: "Giving",
            singular: "Giving account",
            subtitle: "Bank accounts published on the Giving page. Owner access only.",
            route: "giving",
            ownerOnly: true,
            financial: true,
            fields: [
                { name: "purpose", label: "Purpose", type: "text", required: true, max: 120 },
                { name: "bank_name", label: "Bank", type: "text", required: true, max: 120 },
                { name: "account_name", label: "Account name", type: "text", required: true, full: true, max: 160 },
                { name: "account_number", label: "Account number", type: "text", required: true, full: true, max: 34, mono: true, help: "Copy the number character for character. Changing it asks for a second confirmation." },
                { name: "status", label: "Status", type: "status" }
            ],
            columns: [
                {
                    label: "Purpose",
                    render: function (row) {
                        return (
                            "<div><strong style=\"font-weight:600;display:block\">" +
                            esc(row.purpose) +
                            '</strong><span style="font-size:11.5px;color:#6B7280">' +
                            esc(row.bank_name) +
                            " \u00b7 " +
                            esc(row.account_name) +
                            "</span></div>"
                        );
                    }
                },
                { label: "Account number", render: function (row) { return '<span class="mono">' + esc(row.account_number) + "</span>"; } },
                { label: "Status", render: function (row) { return statusPill(row.status); } }
            ],
            publicUrl: "giving.html"
        },

        fellowships: {
            title: "House Fellowships",
            singular: "House fellowship",
            subtitle: "The centres listed on the House Fellowships page.",
            route: "fellowships",
            fields: [
                { name: "name", label: "Centre name", type: "text", required: true, full: true, max: 160 },
                { name: "address", label: "Address", type: "text", full: true, max: 300 },
                { name: "leader", label: "Leader", type: "text", max: 120 },
                { name: "phone", label: "Phone number", type: "text", max: 40, help: "Displayed as entered." },
                { name: "is_online", label: "This centre meets online", type: "checkbox", full: true },
                { name: "notes", label: "Note (optional)", type: "text", full: true, max: 400 },
                { name: "status", label: "Status", type: "status" }
            ],
            columns: [
                {
                    label: "Centre",
                    render: function (row) {
                        return (
                            "<div><strong style=\"font-weight:600;display:block\">" +
                            esc(row.name) +
                            '</strong><span style="font-size:11.5px;color:#6B7280">' +
                            esc(row.leader || "") +
                            "</span></div>"
                        );
                    }
                },
                {
                    label: "Address",
                    render: function (row) {
                        return '<span style="font-size:12.5px">' + esc(row.address || "") + "</span>";
                    }
                },
                { label: "Phone", render: function (row) { return esc(row.phone || "-"); } },
                { label: "Status", render: function (row) { return statusPill(row.status); } }
            ],
            publicUrl: "house-fellowships.html"
        },

        gallery: {
            title: "Gallery",
            singular: "Photo",
            subtitle: "Church-life photographs shown on the About page.",
            route: "gallery",
            fields: [
                { name: "image_url", label: "Photograph", type: "image", folder: "gallery", full: true, required: true },
                { name: "caption", label: "Caption", type: "text", max: 240 },
                { name: "category", label: "Category", type: "text", max: 60, help: "For example: worship, children, outreach." },
                { name: "taken_on", label: "Date taken", type: "date" },
                { name: "status", label: "Status", type: "status" }
            ],
            visual: true,
            publicUrl: "about.html#gallery"
        }
    };

    const PUBLIC_ROUTES = {
        churches: "about.html"
    };

    /* =====================================================
       NAVIGATION
       ===================================================== */

    const NAV = [
        { group: "Overview", items: [{ route: "dashboard", label: "Dashboard Overview", icon: "grid" }] },
        {
            group: "Content",
            items: [
                { route: "events", label: "Events", icon: "calendar" },
                { route: "slides", label: "Homepage Carousel", icon: "image" },
                { route: "media", label: "Sermons & Media", icon: "video" },
                { route: "announcements", label: "Announcements", icon: "megaphone" },
                { route: "faqs", label: "FAQ", icon: "help" }
            ]
        },
        {
            group: "Church",
            items: [
                { route: "church", label: "Church Information", icon: "church" },
                { route: "services", label: "Service Schedules", icon: "clock" },
                { route: "gallery", label: "Gallery", icon: "gallery" },
                { route: "giving", label: "Giving", icon: "naira", owner: true }
            ]
        },
        {
            group: "System",
            items: [
                { route: "admins", label: "Administrators", icon: "users", owner: true },
                { route: "settings", label: "Settings", icon: "settings" }
            ]
        }
    ];

    const PAGE_META = {
        dashboard: { title: "Dashboard Overview", subtitle: "A quick view of the church website" },
        events: { title: "Events", subtitle: "Create and publish church events" },
        slides: { title: "Homepage Carousel", subtitle: "Manage the posters on the homepage" },
        media: { title: "Sermons & Media", subtitle: "Messages, videos and the Catch Up gallery" },
        announcements: { title: "Announcements", subtitle: "Short notices for the homepage" },
        faqs: { title: "FAQ", subtitle: "Questions visitors ask most" },
        church: { title: "Church Information", subtitle: "The details that appear across the website" },
        services: { title: "Service Schedules", subtitle: "Sunday, weekday and special services" },
        gallery: { title: "Gallery", subtitle: "Photographs of church life" },
        giving: { title: "Giving", subtitle: "Bank accounts published on the Giving page" },
        admins: { title: "Administrators", subtitle: "People who can sign in to this dashboard" },
        settings: { title: "Settings", subtitle: "Your account and system details" }
    };

    function renderSidebar() {
        const nav = $("#sidebar-nav");

        nav.innerHTML = NAV.map(function (section) {
            return (
                '<p class="nav-group-title">' +
                esc(section.group) +
                "</p>" +
                section.items
                    .map(function (item) {
                        if (item.owner && state.admin && state.admin.role !== "owner") {
                            return "";
                        }

                        const count =
                            item.route === "dashboard" || !state.counts[item.route]
                                ? ""
                                : '<span class="count">' + state.counts[item.route] + "</span>";

                        return (
                            '<button class="nav-item" type="button" data-route="' +
                            esc(item.route) +
                            '">' +
                            icon(item.icon) +
                            "<span>" +
                            esc(item.label) +
                            "</span>" +
                            count +
                            "</button>"
                        );
                    })
                    .join("")
            );
        }).join("");

        $$("[data-route]", nav).forEach(function (button) {
            button.addEventListener("click", function () {
                navigate(button.getAttribute("data-route"));
                closeMobileNav();
            });
        });
    }

    function markActiveNav() {
        $$("#sidebar-nav [data-route]").forEach(function (button) {
            const route = button.getAttribute("data-route");
            button.classList.toggle("active", route === state.route);
        });

        const meta = PAGE_META[state.route] || PAGE_META.dashboard;
        $("#page-title").textContent = meta.title;
        $("#page-subtitle").textContent = meta.subtitle;
    }

    function navigate(route) {
        const hash = "#/" + route;

        if (window.location.hash === hash) {
            renderRoute();
            return;
        }

        window.location.hash = hash;
    }

    function closeMobileNav() {
        $("#app").classList.remove("nav-open");
    }

    /* =====================================================
       LOGIN / SESSION
       ===================================================== */

    function showLogin(message) {
        $("#app").hidden = true;
        $("#login-screen").hidden = false;

        const errorBox = $("#login-error");

        if (message) {
            $("#login-error-text").textContent = message;
            errorBox.hidden = false;
        } else {
            errorBox.hidden = true;
        }

        $("#login-email").focus();
    }

    function startApp() {
        $("#login-screen").hidden = true;
        $("#app").hidden = false;

        $("#user-name").textContent = state.admin.name || state.admin.email;
        $("#user-role").textContent = state.admin.role;
        $("#user-avatar").textContent = initials(state.admin.name || state.admin.email);

        renderSidebar();
        markActiveNav();

        if (state.admin.must_change_password) {
            openPasswordModal(true);
        }
    }

    async function login(event) {
        event.preventDefault();

        const form = $("#login-form");
        const button = $("#login-submit");
        const email = $("#login-email").value.trim();
        const password = $("#login-password").value;

        $("#login-error").hidden = true;

        if (!email || !password) {
            $("#login-error-text").textContent = "Enter your email address and password.";
            $("#login-error").hidden = false;
            return;
        }

        button.disabled = true;
        button.textContent = "Signing in\u2026";

        try {
            const data = await api("/login", { method: "POST", body: { email, password }, quiet: true });

            state.admin = data.admin;
            state.csrf = data.csrfToken;
            form.reset();
            startApp();
            loadOverview(true);
            navigate(currentRouteFromHash());
        } catch (error) {
            $("#login-error-text").textContent = error.message;
            $("#login-error").hidden = false;
        } finally {
            button.disabled = false;
            button.textContent = "Sign in to the dashboard";
        }
    }

    async function logout() {
        const confirmed = await confirmAction({
            title: "Sign out?",
            message: "You will need your email address and password to sign in again.",
            confirmLabel: "Sign out",
            danger: false
        });

        if (!confirmed) {
            return;
        }

        try {
            await api("/logout", { method: "POST" });
        } catch (error) {
            // Ignore: the local session is cleared either way.
        }

        state.admin = null;
        state.csrf = "";
        window.location.hash = "#/dashboard";
        $("#app").hidden = true;
        showLogin();
    }

    /* =====================================================
       PASSWORD
       ===================================================== */

    function openPasswordModal(forced) {
        const panel = openModal({
            title: forced ? "Choose a new password" : "Change password",
            subtitle: forced ? "The temporary password must be replaced before you continue." : "Use at least 12 characters.",
            dismissible: !forced,
            body:
                '<div class="alert alert-error" id="pw-error" hidden>' +
                icon("alert") +
                "<span></span></div>" +
                '<form id="pw-form" novalidate>' +
                '<div class="field"><label for="pw-current">Current password</label><input class="input" id="pw-current" type="password" autocomplete="current-password" required></div>' +
                '<div class="field"><label for="pw-new">New password</label><input class="input" id="pw-new" type="password" autocomplete="new-password" required><p class="help">12+ characters with upper and lower case, a number and a symbol.</p></div>' +
                '<div class="field"><label for="pw-confirm">Repeat new password</label><input class="input" id="pw-confirm" type="password" autocomplete="new-password" required></div>' +
                "</form>",
            footer:
                (forced ? "" : '<button class="button button-ghost" type="button" data-cancel>Cancel</button>') +
                '<button class="button button-primary" type="submit" form="pw-form" id="pw-submit">Save new password</button>'
        });

        if (!forced) {
            panel.querySelector("[data-cancel]").addEventListener("click", function () {
                closeModal();
            });
        }

        panel.querySelector("#pw-form").addEventListener("submit", async function (event) {
            event.preventDefault();

            const button = panel.querySelector("#pw-submit");
            const errorBox = panel.querySelector("#pw-error");
            const errorText = errorBox.querySelector("span");

            errorBox.hidden = true;
            button.disabled = true;
            button.textContent = "Saving\u2026";

            try {
                await api("/password", {
                    method: "POST",
                    body: {
                        currentPassword: panel.querySelector("#pw-current").value,
                        newPassword: panel.querySelector("#pw-new").value,
                        confirmPassword: panel.querySelector("#pw-confirm").value
                    }
                });

                state.admin.must_change_password = false;
                closeModal();
                toast("Password updated", "success", "Other devices have been signed out.");
            } catch (error) {
                errorText.textContent = error.message;
                errorBox.hidden = false;
            } finally {
                button.disabled = false;
                button.textContent = "Save new password";
            }
        });
    }

    /* =====================================================
       DASHBOARD
       ===================================================== */

    function statCard(iconName, value, label, meta) {
        return (
            '<article class="stat-card"><span class="stat-icon">' +
            icon(iconName, 20) +
            '</span><div><p class="stat-value">' +
            esc(value) +
            '</p><p class="stat-label">' +
            esc(label) +
            "</p>" +
            (meta ? '<p class="stat-meta">' + esc(meta) + "</p>" : "") +
            "</div></article>"
        );
    }

    async function renderDashboard() {
        const view = $("#view");

        view.innerHTML =
            '<div class="page-head"><div><h2>Welcome back' +
            (state.admin && state.admin.name ? ", " + esc(state.admin.name.split(" ")[0]) : "") +
            '</h2><p>Here is what is happening across the Praise Tabernacle website.</p></div>' +
            '<div class="page-actions"><button class="button button-gold" type="button" data-quick="events">' +
            icon("plus") +
            " New event</button></div></div>" +
            '<div id="dash-body"><div class="card"><div class="card-body">' +
            '<div class="skeleton-row"><span class="skeleton thumb"></span><span class="skeleton bar" style="max-width:340px"></span></div>' +
            '<div class="skeleton-row"><span class="skeleton thumb"></span><span class="skeleton bar" style="max-width:280px"></span></div>' +
            '<div class="skeleton-row"><span class="skeleton thumb"></span><span class="skeleton bar" style="max-width:300px"></span></div>' +
            "</div></div></div>";

        view.querySelector("[data-quick]").addEventListener("click", function () {
            navigate("events");
            window.setTimeout(function () {
                openResourceForm("events", null);
            }, 120);
        });

        let data;

        try {
            data = state.overview || (await api("/overview"));
            state.overview = data;
        } catch (error) {
            $("#dash-body").innerHTML =
                '<div class="card"><div class="empty">' +
                '<span class="empty-icon">' +
                icon("alert", 26) +
                "</span><h3>Could not load the overview</h3><p>" +
                esc(error.message) +
                '</p><button class="button button-primary" type="button" data-retry>Try again</button></div></div>';

            $("#dash-body").querySelector("[data-retry]").addEventListener("click", renderDashboard);
            return;
        }

        const counts = data.counts;
        const draftTotal =
            counts.events.draft +
            counts.media.draft +
            counts.announcements.draft +
            counts.faqs.draft +
            counts.slides.draft +
            counts.gallery.draft +
            counts.services.draft;

        state.counts = {
            events: counts.events.total,
            slides: counts.slides.total,
            media: counts.media.total,
            announcements: counts.announcements.total,
            faqs: counts.faqs.total,
            services: counts.services.total,
            gallery: counts.gallery.total,
            giving: counts.giving.total
        };
        renderSidebar();
        markActiveNav();

        const upcoming = data.upcoming || [];
        const recent = data.recent || [];
        const activity = data.activity || [];

        $("#dash-body").innerHTML =
            '<div class="stat-grid">' +
            statCard("calendar", counts.events.published, "Published events", counts.events.total + " in total") +
            statCard("video", counts.media.published, "Published sermons", counts.media.total + " in the library") +
            statCard("help", counts.faqs.published, "Published answers", counts.faqs.total + " questions") +
            statCard("edit", draftTotal, "Items in draft", draftTotal ? "Not visible to visitors" : "Everything is published") +
            "</div>" +
            '<div class="dash-grid">' +
            '<div>' +
            '<section class="card"><div class="card-head"><h3>Quick actions</h3><span class="sub">Start something new</span></div><div class="card-body">' +
            '<div class="quick-grid">' +
            quickAction("events", "calendar", "Add an event", "Poster, date, venue") +
            quickAction("announcements", "megaphone", "Write a notice", "Shown on the homepage") +
            quickAction("media", "video", "Add a sermon", "Paste a YouTube link") +
            quickAction("slides", "image", "Update the carousel", "Homepage posters") +
            quickAction("faqs", "help", "Answer a question", "Add to the FAQ page") +
            quickAction("giving", "naira", "Review giving", "Bank account details") +
            "</div></div></section>" +
            '<section class="card"><div class="card-head"><h3>Recently updated</h3><span class="sub">Latest content changes</span></div>' +
            (recent.length
                ? '<ul class="list">' +
                  recent
                      .map(function (item) {
                          return (
                              '<li class="list-item"><span class="list-dot"></span><div><strong>' +
                              esc(item.title) +
                              "</strong><span>" +
                              esc(item.type + " \u00b7 ") +
                              "</span></div><span class=\"meta\">" +
                              esc(relativeTime(item.updated_at)) +
                              "<br>" +
                              statusPill(item.status) +
                              "</span></li>"
                          );
                      })
                      .join("") +
                  "</ul>"
                : emptyInline("Nothing has been edited yet.")) +
            "</section>" +
            "</div>" +
            '<div>' +
            '<section class="card"><div class="card-head"><h3>Upcoming events</h3><span class="sub">Next in the diary</span></div>' +
            (upcoming.length
                ? '<ul class="list">' +
                  upcoming
                      .map(function (item) {
                          return (
                              '<li class="list-item"><span class="list-dot"></span><div><strong>' +
                              esc(item.title) +
                              "</strong><span>" +
                              esc(eventDateLabel(item)) +
                              (item.venue ? " \u00b7 " + esc(item.venue) : "") +
                              "</span></div></li>"
                          );
                      })
                      .join("") +
                  "</ul>"
                : emptyInline("No published events are scheduled.")) +
            "</section>" +
            '<section class="card"><div class="card-head"><h3>Recent administrator activity</h3><span class="sub">Who changed what</span></div>' +
            (activity.length
                ? '<ul class="list">' +
                  activity
                      .slice(0, 6)
                      .map(function (item) {
                          return (
                              '<li class="list-item"><span class="list-dot"></span><div><strong>' +
                              esc(item.admin_name || "System") +
                              "</strong><span>" +
                              esc(item.summary || item.action) +
                              '</span></div><span class="meta">' +
                              esc(relativeTime(item.created_at)) +
                              "</span></li>"
                          );
                      })
                      .join("") +
                  "</ul>"
                : emptyInline("Activity will appear here as the team works.")) +
            "</section>" +
            "</div></div>";

        $$("[data-quick]", $("#dash-body")).forEach(function (button) {
            button.addEventListener("click", function () {
                const route = button.getAttribute("data-quick");
                navigate(route);
                window.setTimeout(function () {
                    openResourceForm(route === "giving" ? "giving" : route, null);
                }, 120);
            });
        });
    }

    function quickAction(route, iconName, title, subtitle) {
        return (
            '<button class="quick-action" type="button" data-quick="' +
            esc(route) +
            '">' +
            icon(iconName, 19) +
            "<span><strong>" +
            esc(title) +
            "</strong><span>" +
            esc(subtitle) +
            "</span></span></button>"
        );
    }

    function emptyInline(message) {
        return '<div class="empty" style="padding:34px 20px"><p style="margin-bottom:0">' + esc(message) + "</p></div>";
    }

    /* =====================================================
       GENERIC RESOURCE VIEWS
       ===================================================== */

    const viewState = {};

    function getViewState(route) {
        if (!viewState[route]) {
            viewState[route] = { items: [], filter: "all", search: "", page: 1, loaded: false, categories: [] };
        }

        return viewState[route];
    }

    async function loadResource(slug, force) {
        const cfg = RESOURCES[slug];
        const vs = getViewState(slug);

        if (vs.loaded && !force) {
            return vs.items;
        }

        const data = await api("/content/" + slug);
        vs.items = (data.rows || []).map(normalizeRow);

        if (slug === "faqs") {
            const cats = await api("/content/faq-categories");
            vs.categories = cats.rows || [];
            const names = {};
            vs.categories.forEach(function (category) {
                names[category.id] = category.name;
            });
            vs.items.forEach(function (item) {
                item.category_name = names[item.category_id] || "";
            });
        }

        vs.loaded = true;

        return vs.items;
    }

    function statusCounts(items) {
        return {
            all: items.length,
            draft: items.filter(function (item) { return item.status === "draft"; }).length,
            published: items.filter(function (item) { return item.status === "published"; }).length,
            archived: items.filter(function (item) { return item.status === "archived"; }).length
        };
    }

    function filteredItems(slug) {
        const vs = getViewState(slug);
        const term = vs.search.toLowerCase();

        return vs.items.filter(function (item) {
            if (vs.filter !== "all" && item.status !== vs.filter) {
                return false;
            }

            if (!term) {
                return true;
            }

            return JSON.stringify(item).toLowerCase().includes(term);
        });
    }

    async function renderResource(slug) {
        const cfg = RESOURCES[slug];
        const vs = getViewState(slug);
        const view = $("#view");

        view.innerHTML =
            '<div class="page-head"><div><h2>' +
            esc(cfg.title) +
            "</h2><p>" +
            esc(cfg.subtitle) +
            "</p></div>" +
            '<div class="page-actions">' +
            '<button class="button button-ghost" type="button" data-refresh>' +
            icon("refresh") +
            " Refresh</button>" +
            '<button class="button button-primary" type="button" data-new>' +
            icon("plus") +
            " New " +
            esc(cfg.singular.toLowerCase()) +
            "</button></div></div>" +
            '<section class="card">' +
            '<div class="toolbar">' +
            '<div class="search-box">' +
            icon("search") +
            '<input type="search" placeholder="Search ' +
            esc(cfg.title.toLowerCase()) +
            '" aria-label="Search" data-search value="' +
            esc(vs.search) +
            '">' +
            "</div>" +
            '<div class="tabs" role="tablist" data-tabs></div>' +
            '<span class="sub" style="font-size:12px;color:#6B7280" data-total></span>' +
            "</div>" +
            '<div data-table><div class="card-body"><div class="skeleton-row"><span class="skeleton thumb"></span><span class="skeleton bar" style="max-width:320px"></span></div><div class="skeleton-row"><span class="skeleton thumb"></span><span class="skeleton bar" style="max-width:260px"></span></div></div></div>' +
            '<div data-pagination></div>' +
            "</section>" +
            (cfg.extraPanel ? '<div data-extra></div>' : "");

        view.querySelector("[data-new]").addEventListener("click", function () {
            openResourceForm(slug, null);
        });

        view.querySelector("[data-refresh]").addEventListener("click", async function () {
            vs.loaded = false;
            await renderResource(slug);
            toast("Refreshed", "info");
        });

        const search = view.querySelector("[data-search]");
        search.addEventListener(
            "input",
            debounce(function () {
                vs.search = search.value;
                vs.page = 1;
                paintTable(slug);
            }, 180)
        );

        try {
            await loadResource(slug, !vs.loaded);
        } catch (error) {
            view.querySelector("[data-table]").innerHTML =
                '<div class="empty"><span class="empty-icon">' +
                icon("alert", 26) +
                '</span><h3>Could not load ' +
                esc(cfg.title.toLowerCase()) +
                "</h3><p>" +
                esc(error.message) +
                '</p><button class="button button-primary" type="button" data-retry>Try again</button></div>';

            view.querySelector("[data-retry]").addEventListener("click", function () {
                renderResource(slug);
            });
            return;
        }

        paintTable(slug);

        if (cfg.extraPanel) {
            renderFaqCategories();
        }
    }

    function paintTable(slug) {
        const cfg = RESOURCES[slug];
        const vs = getViewState(slug);
        const view = $("#view");
        const tabs = view.querySelector("[data-tabs]");
        const counts = statusCounts(vs.items);

        tabs.innerHTML = ["all", "draft", "published", "archived"]
            .map(function (key) {
                return (
                    '<button class="tab' +
                    (vs.filter === key ? " active" : "") +
                    '" type="button" role="tab" data-filter="' +
                    key +
                    '">' +
                    (key === "all" ? "All" : key.charAt(0).toUpperCase() + key.slice(1)) +
                    '<span class="n">' +
                    counts[key] +
                    "</span></button>"
                );
            })
            .join("");

        $$("[data-filter]", tabs).forEach(function (button) {
            button.addEventListener("click", function () {
                vs.filter = button.getAttribute("data-filter");
                vs.page = 1;
                paintTable(slug);
            });
        });

        view.querySelector("[data-total]").textContent =
            vs.items.length + " item" + (vs.items.length === 1 ? "" : "s");

        const rows = filteredItems(slug);
        const pageSize = 10;
        const pages = Math.max(1, Math.ceil(rows.length / pageSize));
        const page = Math.min(vs.page, pages);
        const slice = rows.slice((page - 1) * pageSize, page * pageSize);
        const table = view.querySelector("[data-table]");

        if (!vs.items.length) {
            table.innerHTML =
                '<div class="empty"><span class="empty-icon">' +
                icon(cfg.visual ? "image" : "inbox", 26) +
                "</span><h3>Nothing here yet</h3><p>" +
                esc("Add your first " + cfg.singular.toLowerCase() + " and it will appear here. Drafts stay private until you publish them.") +
                '</p><button class="button button-gold" type="button" data-empty-new>' +
                icon("plus") +
                " New " +
                esc(cfg.singular.toLowerCase()) +
                "</button></div>";

            table.querySelector("[data-empty-new]").addEventListener("click", function () {
                openResourceForm(slug, null);
            });
        } else if (!rows.length) {
            table.innerHTML =
                '<div class="empty"><span class="empty-icon">' +
                icon("search", 26) +
                '</span><h3>No matches</h3><p>Try a different search or status filter.</p></div>';
        } else if (cfg.visual) {
            table.innerHTML = '<div class="visual-grid">' + slice.map(function (row) { return visualCard(slug, row); }).join("") + "</div>";
            bindRowActions(table, slug);
        } else {
            table.innerHTML =
                '<div class="table-wrap"><table class="data"><thead><tr>' +
                cfg.columns.map(function (column) { return "<th>" + esc(column.label) + "</th>"; }).join("") +
                '<th style="text-align:right">Actions</th></tr></thead><tbody>' +
                slice.map(function (row) { return tableRow(slug, row); }).join("") +
                "</tbody></table></div>";
            bindRowActions(table, slug);
        }

        const pagination = view.querySelector("[data-pagination]");

        if (rows.length > pageSize) {
            pagination.innerHTML =
                '<div class="pagination"><span>Showing ' +
                ((page - 1) * pageSize + 1) +
                "\u2013" +
                Math.min(page * pageSize, rows.length) +
                " of " +
                rows.length +
                '</span><div class="page-buttons">' +
                '<button type="button" data-page="' +
                (page - 1) +
                '"' +
                (page === 1 ? " disabled" : "") +
                ">Previous</button>" +
                Array.from({ length: pages }, function (_, index) {
                    return (
                        '<button type="button" data-page="' +
                        (index + 1) +
                        '"' +
                        (index + 1 === page ? ' class="active"' : "") +
                        ">" +
                        (index + 1) +
                        "</button>"
                    );
                }).join("") +
                '<button type="button" data-page="' +
                (page + 1) +
                '"' +
                (page === pages ? " disabled" : "") +
                ">Next</button></div></div>";

            $$("[data-page]", pagination).forEach(function (button) {
                button.addEventListener("click", function () {
                    vs.page = Number(button.getAttribute("data-page"));
                    paintTable(slug);
                });
            });
        } else {
            pagination.innerHTML = "";
        }
    }

    function rowThumb(row, field) {
        const url = row[field || "image_url"];

        if (!url) {
            return '<span class="cell-thumb placeholder">No<br>image</span>';
        }

        return '<img class="cell-thumb" src="' + esc(url) + '" alt="">';
    }

    function tableRow(slug, row) {
        const cfg = RESOURCES[slug];

        return (
            "<tr>" +
            cfg.columns
                .map(function (column) {
                    return "<td>" + column.render(row) + "</td>";
                })
                .join("") +
            '<td><div class="row-actions">' +
            (cfg.preview
                ? '<button class="icon-button" type="button" data-preview="' + esc(row.id) + '" aria-label="Preview" title="Preview">' + icon("eye") + "</button>"
                : "") +
            '<button class="icon-button" type="button" data-move="up" data-id="' + esc(row.id) + '" aria-label="Move up" title="Move up">' + icon("up") + "</button>" +
            '<button class="icon-button" type="button" data-move="down" data-id="' + esc(row.id) + '" aria-label="Move down" title="Move down">' + icon("down") + "</button>" +
            '<button class="icon-button" type="button" data-edit="' + esc(row.id) + '" aria-label="Edit" title="Edit">' + icon("edit") + "</button>" +
            '<button class="icon-button danger" type="button" data-delete="' + esc(row.id) + '" aria-label="Delete" title="Delete">' + icon("trash") + "</button>" +
            "</div></td></tr>"
        );
    }

    function visualCard(slug, row) {
        const isDraft = row.status !== "published";
        const title = row.title || row.caption || "Untitled";
        const subtitle = row.subtitle || (row.published_on ? formatDate(row.published_on) : row.category || "");

        return (
            '<article class="visual-card' +
            (isDraft ? " is-draft" : "") +
            '">' +
            '<div class="visual-thumb"><img src="' +
            esc(row.image_url || "") +
            '" alt="" loading="lazy"><span class="badge">' +
            statusPill(row.status) +
            '</span><span class="order">#' +
            esc(row.sort_order) +
            "</span></div>" +
            '<div class="visual-body"><strong>' +
            esc(title) +
            "</strong><span>" +
            esc(subtitle) +
            "</span></div>" +
            '<div class="visual-foot">' +
            (RESOURCES[slug].preview
                ? '<button class="icon-button" type="button" data-preview="' + esc(row.id) + '" aria-label="Preview">' + icon("eye") + "</button>"
                : "") +
            '<button class="icon-button" type="button" data-move="up" data-id="' + esc(row.id) + '" aria-label="Move up">' + icon("up") + "</button>" +
            '<button class="icon-button" type="button" data-move="down" data-id="' + esc(row.id) + '" aria-label="Move down">' + icon("down") + "</button>" +
            '<span class="spacer"></span>' +
            '<button class="icon-button" type="button" data-edit="' + esc(row.id) + '" aria-label="Edit">' + icon("edit") + "</button>" +
            '<button class="icon-button danger" type="button" data-delete="' + esc(row.id) + '" aria-label="Delete">' + icon("trash") + "</button>" +
            "</div></article>"
        );
    }

    function bindRowActions(root, slug) {
        const vs = getViewState(slug);

        function findRow(id) {
            return vs.items.find(function (item) {
                return item.id === id;
            });
        }

        $$("[data-edit]", root).forEach(function (button) {
            button.addEventListener("click", function () {
                openResourceForm(slug, findRow(button.getAttribute("data-edit")));
            });
        });

        $$("[data-preview]", root).forEach(function (button) {
            button.addEventListener("click", function () {
                openPreview(slug, findRow(button.getAttribute("data-preview")));
            });
        });

        $$("[data-delete]", root).forEach(function (button) {
            button.addEventListener("click", function () {
                deleteItem(slug, findRow(button.getAttribute("data-delete")));
            });
        });

        $$("[data-move]", root).forEach(function (button) {
            button.addEventListener("click", function () {
                moveItem(slug, button.getAttribute("data-id"), button.getAttribute("data-move"));
            });
        });
    }

    /* =====================================================
       RESOURCE FORM
       ===================================================== */

    function fieldHtml(field, row) {
        const value = row ? row[field.name] : field.type === "status" ? "draft" : "";
        const classes = field.type === "textarea" ? "textarea" : field.type === "select" ? "select" : "input";
        const attrName = 'name="' + field.name + '"';

        if (field.type === "checkbox") {
            return (
                '<div class="field full"><div class="checkbox-row"><input type="checkbox" id="f-' +
                field.name +
                '" name="' +
                field.name +
                '"' +
                (value ? " checked" : "") +
                '><label for="f-' +
                field.name +
                '">' +
                esc(field.label) +
                (field.help ? '<p class="help">' + esc(field.help) + "</p>" : "") +
                "</label></div></div>"
            );
        }

        if (field.type === "hidden") {
            return (
                '<input type="hidden" name="' +
                field.name +
                '" value="' +
                esc(value || "") +
                '">'
            );
        }

        let control = "";

        if (field.type === "textarea") {
            control =
                '<textarea class="textarea" id="f-' +
                field.name +
                '" ' +
                attrName +
                (field.required ? " required" : "") +
                ' rows="5">' +
                esc(value) +
                "</textarea>";
        } else if (field.type === "status") {
            control =
                '<select class="select" id="f-' +
                field.name +
                '" ' +
                attrName +
                ">" +
                STATUS_OPTIONS.map(function (option) {
                    return (
                        '<option value="' +
                        option.value +
                        '"' +
                        (String(value || "draft") === option.value ? " selected" : "") +
                        ">" +
                        esc(option.label) +
                        "</option>"
                    );
                }).join("") +
                "</select>";
        } else if (field.type === "select") {
            const options =
                field.optionsSource === "faqCategories"
                    ? getViewState("faqs").categories.map(function (category) {
                          return { value: category.id, label: category.name };
                      })
                    : field.options || [];

            control =
                '<select class="select" id="f-' +
                field.name +
                '" ' +
                attrName +
                (field.required ? " required" : "") +
                ">" +
                (field.allowEmpty ? '<option value="">No category</option>' : "") +
                options
                    .map(function (option) {
                        return (
                            '<option value="' +
                            esc(option.value) +
                            '"' +
                            (String(value) === String(option.value) ? " selected" : "") +
                            ">" +
                            esc(option.label) +
                            "</option>"
                        );
                    })
                    .join("") +
                "</select>";
        } else if (field.type === "datetime") {
            control =
                '<input class="input" type="datetime-local" id="f-' +
                field.name +
                '" ' +
                attrName +
                ' value="' +
                esc(inputDateValue(value)) +
                '">';
        } else if (field.type === "date") {
            control =
                '<input class="input" type="date" id="f-' +
                field.name +
                '" ' +
                attrName +
                ' value="' +
                esc(value || "") +
                '">';
        } else if (field.type === "image") {
            control = imageFieldHtml(field, value);
        } else if (field.type === "youtube") {
            control =
                '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
                '<input class="input" style="flex:1;min-width:220px" type="url" id="f-' +
                field.name +
                '" ' +
                attrName +
                ' value="' +
                esc(value || "") +
                '" placeholder="https://www.youtube.com/watch?v=...">' +
                '<button class="button button-ghost" type="button" data-youtube-fetch>' +
                icon("refresh") +
                " Fetch details</button></div>" +
                '<p class="help">The title and thumbnail are filled in automatically.</p>' +
                '<div data-youtube-preview style="margin-top:10px"></div>';
        } else {
            control =
                '<input class="' +
                classes +
                '" type="' +
                (field.type === "number" ? "number" : field.type === "url" ? "url" : "text") +
                '" id="f-' +
                field.name +
                '" ' +
                attrName +
                ' value="' +
                esc(value === null || value === undefined ? "" : value) +
                '"' +
                (field.mono ? ' style="font-family:ui-monospace,Menlo,monospace;letter-spacing:0.6px"' : "") +
                (field.required ? " required" : "") +
                ' placeholder="' +
                esc(field.placeholder || "") +
                '">';
        }

        return (
            '<div class="field ' +
            (field.full ? "full" : "") +
            '"><label for="f-' +
            field.name +
            '">' +
            esc(field.label) +
            (field.required ? ' <span style="color:#B3261E">*</span>' : "") +
            "</label>" +
            control +
            (field.type !== "youtube" && field.help ? '<p class="help">' + esc(field.help) + "</p>" : "") +
            "</div>"
        );
    }

    function imageFieldHtml(field, value) {
        return (
            '<div class="uploader" data-folder="' +
            esc(field.folder || "church") +
            '">' +
            '<div class="uploader-preview" data-preview-box>' +
            (value
                ? '<img src="' + esc(value) + '" alt="">'
                : "No image<br>selected") +
            "</div>" +
            '<div class="uploader-body">' +
            '<p>JPEG, PNG, WebP or GIF. Large photos are resized automatically before upload.</p>' +
            '<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-image-input aria-label="' +
            esc(field.label) +
            '">' +
            '<div data-upload-status class="help"></div>' +
            '<div class="upload-progress" data-progress hidden><span></span></div>' +
            '<input type="hidden" name="' +
            field.name +
            '" value="' +
            esc(value || "") +
            '">' +
            (value
                ? '<button class="button button-sm button-danger-ghost" type="button" data-clear-image style="margin-top:8px">Remove image</button>'
                : "") +
            "</div></div>"
        );
    }

    function openResourceForm(slug, row) {
        const cfg = RESOURCES[slug];
        const isEdit = Boolean(row);

        let previewLink = "";

        if (isEdit && cfg.publicUrl) {
            previewLink =
                '<a class="button button-ghost" href="' +
                publicUrl(cfg.publicUrl) +
                '" target="_blank" rel="noopener">' +
                icon("external") +
                " View page</a>";
        }

        const panel = openModal({
            title: (isEdit ? "Edit " : "New ") + cfg.singular.toLowerCase(),
            subtitle: cfg.subtitle,
            size: "lg",
            body: '<form id="resource-form" novalidate><div class="form-grid">' + cfg.fields.map(function (field) { return fieldHtml(field, row); }).join("") + "</div></form>",
            footer:
                '<div class="left">' +
                (isEdit
                    ? '<button class="button button-danger-ghost" type="button" data-delete-here>' +
                      icon("trash") +
                      " Delete</button>"
                    : "") +
                "</div>" +
                previewLink +
                '<button class="button button-ghost" type="button" data-cancel>Cancel</button>' +
                '<button class="button button-primary" type="submit" form="resource-form" data-save>' +
                (isEdit ? "Save changes" : "Create " + cfg.singular.toLowerCase()) +
                "</button>"
        });

        const form = panel.querySelector("#resource-form");
        const saveButton = panel.querySelector("[data-save]");
        const originalNumber = row ? row.account_number : "";

        panel.querySelector("[data-cancel]").addEventListener("click", function () {
            closeModal();
        });

        if (isEdit) {
            panel.querySelector("[data-delete-here]").addEventListener("click", function () {
                closeModal(true);
                deleteItem(slug, row);
            });
        }

        bindImageFields(panel);
        bindYouTubeField(panel, slug);

        form.addEventListener("submit", async function (event) {
            event.preventDefault();

            if (!form.reportValidity()) {
                return;
            }

            const body = {};
            let problem = "";

            cfg.fields.forEach(function (field) {
                if (field.type === "image" || field.type === "youtube") {
                    return;
                }

                const input = form.querySelector('[name="' + field.name + '"]');

                if (!input) {
                    return;
                }

                if (field.type === "checkbox") {
                    body[field.name] = input.checked;
                    return;
                }

                body[field.name] = input.value;

                if (field.required && !input.value.trim()) {
                    problem = field.label + " is required.";
                    input.setAttribute("aria-invalid", "true");
                    input.focus();
                }
            });

            cfg.fields.forEach(function (field) {
                if (field.type === "image") {
                    const input = form.querySelector('[name="' + field.name + '"]');
                    body[field.name] = input ? input.value : "";
                }

                if (field.type === "youtube") {
                    body.youtube_url = form.querySelector('[name="youtube_url"]').value;
                }
            });

            if (problem) {
                toast("Check the form", "error", problem);
                return;
            }

            if (cfg.financial && isEdit && body.account_number !== originalNumber) {
                const ok = await confirmAction({
                    title: "Change the account number?",
                    message:
                        "You are changing the account number for " + row.purpose + ". Visitors will see the new number as soon as this account is published.",
                    note: "This change is recorded in the activity log with your name.",
                    confirmLabel: "Yes, change it",
                    danger: true
                });

                if (!ok) {
                    return;
                }

                body.confirmFinancial = true;
            }

            saveButton.disabled = true;
            saveButton.textContent = "Saving\u2026";

            try {
                if (isEdit) {
                    await api("/content/" + slug + "/" + row.id, { method: "PATCH", body: body });
                } else {
                    await api("/content/" + slug, { method: "POST", body: body });
                }

                getViewState(slug).loaded = false;
                state.overview = null;
                closeModal();
                toast(isEdit ? cfg.singular + " updated" : cfg.singular + " created", "success", "The website shows published content automatically.");
                await renderResource(slug);
            } catch (error) {
                toast("Could not save", "error", error.message);
            } finally {
                saveButton.disabled = false;
                saveButton.textContent = isEdit ? "Save changes" : "Create " + cfg.singular.toLowerCase();
            }
        });
    }

    /* =====================================================
       IMAGE UPLOAD
       ===================================================== */

    function readFile(file) {
        return new Promise(function (resolve, reject) {
            const reader = new FileReader();
            reader.onload = function () {
                resolve(reader.result);
            };
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    }

    function loadImage(src) {
        return new Promise(function (resolve, reject) {
            const image = new Image();
            image.onload = function () {
                resolve(image);
            };
            image.onerror = reject;
            image.src = src;
        });
    }

    async function prepareImage(file) {
        if (file.size > 20 * 1024 * 1024) {
            throw new Error("Choose an image smaller than 20 MB.");
        }

        if (file.type === "image/gif") {
            if (file.size > 3 * 1024 * 1024) {
                throw new Error("GIF images must be smaller than 3 MB.");
            }

            return { data: await readFile(file), contentType: file.type };
        }

        const dataUrl = await readFile(file);
        const image = await loadImage(dataUrl);
        const maxWidth = 1920;
        const scale = Math.min(1, maxWidth / image.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);

        const context = canvas.getContext("2d");
        context.imageSmoothingQuality = "high";
        context.drawImage(image, 0, 0, canvas.width, canvas.height);

        const usePng = file.type === "image/png" && file.size < 900 * 1024;

        return {
            data: canvas.toDataURL(usePng ? "image/png" : "image/jpeg", 0.86),
            contentType: usePng ? "image/png" : "image/jpeg"
        };
    }

    function bindImageFields(panel) {
        $$("[data-image-input]", panel).forEach(function (input) {
            input.addEventListener("change", async function () {
                const file = input.files && input.files[0];

                if (!file) {
                    return;
                }

                const box = input.closest(".uploader");
                const previewBox = box.querySelector("[data-preview-box]");
                const hidden = box.querySelector('input[type="hidden"]');
                const status = box.querySelector("[data-upload-status]");
                const progress = box.querySelector("[data-progress]");

                progress.hidden = false;
                status.textContent = "Preparing image\u2026";

                try {
                    const prepared = await prepareImage(file);
                    const folder = box.getAttribute("data-folder") || "church";

                    status.textContent = "Uploading\u2026";

                    const result = await api("/upload", {
                        method: "POST",
                        body: {
                            folder: folder,
                            filename: file.name,
                            contentType: prepared.contentType,
                            data: prepared.data
                        }
                    });

                    hidden.value = result.url;
                    previewBox.innerHTML = '<img src="' + esc(result.url) + '" alt="">';
                    status.textContent = "Uploaded. Save the form to apply it.";
                    toast("Image uploaded", "success");
                } catch (error) {
                    status.textContent = "";
                    toast("Upload failed", "error", error.message);
                } finally {
                    progress.hidden = true;
                    input.value = "";
                }
            });
        });

        $$("[data-clear-image]", panel).forEach(function (button) {
            button.addEventListener("click", function () {
                const box = button.closest(".uploader");
                box.querySelector('input[type="hidden"]').value = "";
                box.querySelector("[data-preview-box]").textContent = "No image selected";
                button.remove();
            });
        });
    }

    function bindYouTubeField(panel, slug) {
        const fetchButton = panel.querySelector("[data-youtube-fetch]");

        if (!fetchButton) {
            return;
        }

        const urlInput = panel.querySelector('[name="youtube_url"]');
        const preview = panel.querySelector("[data-youtube-preview]");
        const titleInput = panel.querySelector('[name="title"]');
        const thumbInput = panel.querySelector('[name="thumbnail_url"]');
        const thumbBox = panel.querySelector("[data-preview-box]");

        async function fetchDetails() {
            const value = urlInput.value.trim();

            if (!value) {
                toast("Paste a YouTube link first", "info");
                urlInput.focus();
                return;
            }

            fetchButton.disabled = true;
            fetchButton.textContent = "Looking up\u2026";

            try {
                const data = await api("/youtube?url=" + encodeURIComponent(value));

                if (data.title && titleInput && !titleInput.value.trim()) {
                    titleInput.value = data.title;
                }

                if (thumbInput) {
                    thumbInput.value = data.thumbnail;
                }

                if (thumbBox) {
                    thumbBox.innerHTML = '<img src="' + esc(data.thumbnail) + '" alt="">';
                }

                preview.innerHTML =
                    '<div class="preview-box"><img src="' +
                    esc(data.thumbnail) +
                    '" alt=""><div class="preview-copy"><p class="kicker">YouTube</p><h4>' +
                    esc(data.title || "Video found") +
                    '</h4><p class="mono">' +
                    esc(data.videoId) +
                    "</p></div></div>";

                const idField = panel.querySelector('[name="youtube_id"]');

                if (idField) {
                    idField.value = data.videoId;
                }

                toast("YouTube details loaded", "success");
            } catch (error) {
                toast("Could not read the link", "error", error.message);
            } finally {
                fetchButton.disabled = false;
                fetchButton.innerHTML = icon("refresh") + " Fetch details";
            }
        }

        fetchButton.addEventListener("click", fetchDetails);
        urlInput.addEventListener("blur", function () {
            if (urlInput.value.trim() && urlInput.value !== urlInput.dataset.lastFetch) {
                urlInput.dataset.lastFetch = urlInput.value;
                fetchDetails();
            }
        });
    }

    /* =====================================================
       PREVIEW / DELETE / REORDER
       ===================================================== */

    function openPreview(slug, row) {
        const cfg = RESOURCES[slug];
        let body = "";

        if (cfg.visual) {
            body =
                '<div class="preview-box"><img src="' +
                esc(row.image_url || row.poster_url || "") +
                '" alt=""><div class="preview-copy"><p class="kicker">' +
                esc(row.status === "published" ? "Live on the website" : "Draft preview") +
                "</p><h4>" +
                esc(row.title || row.caption || "Untitled") +
                "</h4><p>" +
                esc(row.subtitle || row.category || "") +
                "</p></div></div>";
        } else if (slug === "events") {
            body =
                '<div class="preview-box">' +
                (row.poster_url ? '<img src="' + esc(row.poster_url) + '" alt="">' : "") +
                '<div class="preview-copy"><p class="kicker">Upcoming event</p><h4>' +
                esc(row.title) +
                "</h4><p>" +
                esc(eventDateLabel(row)) +
                (row.venue ? " \u00b7 " + esc(row.venue) : "") +
                "</p>" +
                (row.description ? '<p style="margin-top:8px">' + nl2br(row.description) + "</p>" : "") +
                "</div>" +
                (row.status !== "published"
                    ? '<div class="preview-note">This is a draft. Publish it to show it on the website.</div>'
                    : "") +
                "</div>";
        } else if (slug === "media") {
            const thumb =
                row.thumbnail_url ||
                (row.youtube_id ? "https://i.ytimg.com/vi/" + row.youtube_id + "/hqdefault.jpg" : "");

            body =
                '<div class="preview-box">' +
                (thumb ? '<img src="' + esc(thumb) + '" alt="">' : "") +
                '<div class="preview-copy"><p class="kicker">' +
                esc(row.category || "Sermon") +
                "</p><h4>" +
                esc(row.title) +
                "</h4><p>" +
                esc(row.published_on ? formatDate(row.published_on) : "") +
                "</p></div>" +
                (row.status !== "published" ? '<div class="preview-note">Draft - not visible to visitors.</div>' : "") +
                "</div>";
        } else {
            body =
                '<div class="preview-box"><div class="preview-copy"><p class="kicker">Preview</p><h4>' +
                esc(row.title || row.name || row.question || "Item") +
                "</h4><p>" +
                esc(row.description || row.answer || row.body || row.address || "") +
                "</p></div></div>";
        }

        openModal({
            title: "Preview",
            subtitle: cfg.singular + " as visitors will see it",
            body: body,
            footer:
                (cfg.publicUrl && row.status === "published"
                    ? '<a class="button button-ghost" href="' +
                      publicUrl(cfg.publicUrl) +
                      '" target="_blank" rel="noopener">' +
                      icon("external") +
                      " Open website</a>"
                    : "") +
                '<button class="button button-primary" type="button" data-close>Close</button>'
        });
    }

    async function deleteItem(slug, row) {
        const cfg = RESOURCES[slug];
        const label = row.title || row.name || row.question || row.caption || cfg.singular;

        const confirmed = await confirmAction({
            title: "Delete " + cfg.singular.toLowerCase() + "?",
            message: '"' + label + '" will be permanently removed from the dashboard and the public website.',
            note: "This cannot be undone. If you only want to hide it, change its status to Archived instead.",
            confirmLabel: "Delete permanently"
        });

        if (!confirmed) {
            return;
        }

        try {
            await api("/content/" + slug + "/" + row.id, { method: "DELETE" });
            getViewState(slug).loaded = false;
            state.overview = null;
            toast(cfg.singular + " deleted", "success");
            await renderResource(slug);
        } catch (error) {
            toast("Could not delete", "error", error.message);
        }
    }

    async function moveItem(slug, id, direction) {
        const vs = getViewState(slug);
        const ordered = vs.items.slice().sort(function (a, b) {
            return (a.sort_order || 0) - (b.sort_order || 0);
        });
        const index = ordered.findIndex(function (item) {
            return item.id === id;
        });
        const target = direction === "up" ? index - 1 : index + 1;

        if (index === -1 || target < 0 || target >= ordered.length) {
            return;
        }

        const swap = ordered[index];
        ordered[index] = ordered[target];
        ordered[target] = swap;

        try {
            await api("/content/" + slug + "/reorder", {
                method: "POST",
                body: { ids: ordered.map(function (item) { return item.id; }) }
            });

            vs.loaded = false;
            await renderResource(slug);
        } catch (error) {
            toast("Could not reorder", "error", error.message);
        }
    }

    /* =====================================================
       FAQ CATEGORIES PANEL
       ===================================================== */

    function renderFaqCategories() {
        const host = $("#view [data-extra]");

        if (!host) {
            return;
        }

        const vs = getViewState("faqs");

        host.innerHTML =
            '<section class="card"><div class="card-head"><h3>Categories</h3><span class="sub">Group questions so visitors can scan them</span>' +
            '<span class="spacer"></span><button class="button button-sm button-ghost" type="button" data-new-category>' +
            icon("plus") +
            " Add category</button></div><div class=\"card-body\"><div class=\"chip-row\">" +
            (vs.categories.length
                ? vs.categories
                      .map(function (category) {
                          return (
                              '<span class="chip">' +
                              esc(category.name) +
                              '<button type="button" data-edit-category="' +
                              esc(category.id) +
                              '" aria-label="Rename category">' +
                              icon("edit", 13) +
                              '</button><button type="button" data-delete-category="' +
                              esc(category.id) +
                              '" aria-label="Delete category">&times;</button></span>'
                          );
                      })
                      .join("")
                : '<p style="font-size:13px;color:#6B7280">No categories yet.</p>') +
            "</div></div></section>";

        host.querySelector("[data-new-category]").addEventListener("click", function () {
            openCategoryForm(null);
        });

        $$("[data-edit-category]", host).forEach(function (button) {
            button.addEventListener("click", function () {
                const category = vs.categories.find(function (item) {
                    return item.id === button.getAttribute("data-edit-category");
                });
                openCategoryForm(category);
            });
        });

        $$("[data-delete-category]", host).forEach(function (button) {
            button.addEventListener("click", async function () {
                const category = vs.categories.find(function (item) {
                    return item.id === button.getAttribute("data-delete-category");
                });

                const ok = await confirmAction({
                    title: "Delete category?",
                    message: '"' + category.name + '" will be removed. Questions in it stay published but become uncategorised.',
                    confirmLabel: "Delete category"
                });

                if (!ok) {
                    return;
                }

                try {
                    await api("/content/faq-categories/" + category.id, { method: "DELETE" });
                    getViewState("faqs").loaded = false;
                    await renderResource("faqs");
                    toast("Category deleted", "success");
                } catch (error) {
                    toast("Could not delete", "error", error.message);
                }
            });
        });
    }

    function openCategoryForm(category) {
        const isEdit = Boolean(category);
        const panel = openModal({
            title: isEdit ? "Rename category" : "New FAQ category",
            size: "sm",
            body:
                '<form id="cat-form"><div class="field"><label for="cat-name">Category name</label><input class="input" id="cat-name" required value="' +
                esc(category ? category.name : "") +
                '"></div></form>',
            footer:
                '<button class="button button-ghost" type="button" data-cancel>Cancel</button>' +
                '<button class="button button-primary" type="submit" form="cat-form">Save</button>'
        });

        panel.querySelector("[data-cancel]").addEventListener("click", function () {
            closeModal();
        });

        panel.querySelector("#cat-form").addEventListener("submit", async function (event) {
            event.preventDefault();
            const name = panel.querySelector("#cat-name").value.trim();

            if (!name) {
                return;
            }

            try {
                if (isEdit) {
                    await api("/content/faq-categories/" + category.id, { method: "PATCH", body: { name } });
                } else {
                    await api("/content/faq-categories", { method: "POST", body: { name, status: "published" } });
                }

                getViewState("faqs").loaded = false;
                closeModal();
                await renderResource("faqs");
                toast("Category saved", "success");
            } catch (error) {
                toast("Could not save", "error", error.message);
            }
        });
    }

    /* =====================================================
       CHURCH INFORMATION
       ===================================================== */

    const CHURCH_SECTIONS = [
        {
            title: "Identity",
            fields: [
                { name: "church_name", label: "Church name", type: "text" },
                { name: "tagline", label: "Tagline", type: "text" },
                { name: "logo_url", label: "Logo", type: "image", folder: "church", full: true }
            ]
        },
        {
            title: "Location & contact",
            fields: [
                { name: "address_line1", label: "Address line 1", type: "text", full: true },
                { name: "address_line2", label: "Address line 2", type: "text", full: true },
                { name: "phone", label: "Phone", type: "text" },
                { name: "whatsapp", label: "WhatsApp number", type: "text", help: "Digits only, including country code." },
                { name: "email", label: "Email", type: "text" },
                { name: "office_hours", label: "Office hours", type: "text" }
            ]
        },
        {
            title: "About the church",
            fields: [
                { name: "about_intro", label: "Introduction", type: "textarea", full: true, max: 4000 },
                { name: "about_history", label: "Church history", type: "textarea", full: true, max: 6000 },
                { name: "vision", label: "Vision", type: "textarea", full: true, max: 2000 },
                { name: "mission", label: "Mission", type: "textarea", full: true, max: 2000 }
            ]
        },
        {
            title: "Scripture & links",
            fields: [
                { name: "scripture_verse", label: "Motto scripture", type: "textarea", full: true, max: 600 },
                { name: "scripture_reference", label: "Scripture reference", type: "text" },
                { name: "youtube_url", label: "YouTube", type: "url" },
                { name: "instagram_url", label: "Instagram", type: "url" },
                { name: "facebook_url", label: "Facebook", type: "url" },
                { name: "giving_note", label: "Giving note", type: "textarea", full: true, max: 1200 }
            ]
        }
    ];

    async function renderChurch() {
        const view = $("#view");

        view.innerHTML =
            '<div class="page-head"><div><h2>Church Information</h2><p>The details that appear in the footer, on the About page and on the contact page.</p></div></div>' +
            '<div class="card"><div class="card-body"><div class="skeleton-row"><span class="skeleton bar" style="max-width:300px"></span></div><div class="skeleton-row"><span class="skeleton bar" style="max-width:240px"></span></div></div></div>';

        let settings = {};

        try {
            const data = await api("/settings");
            settings = normalizeRow(data.settings || {});
        } catch (error) {
            view.innerHTML =
                '<div class="page-head"><div><h2>Church Information</h2></div></div><div class="card"><div class="empty"><span class="empty-icon">' +
                icon("alert", 26) +
                "</span><h3>Could not load the details</h3><p>" +
                esc(error.message) +
                '</p><button class="button button-primary" type="button" data-retry>Try again</button></div></div>';

            view.querySelector("[data-retry]").addEventListener("click", renderChurch);
            return;
        }

        const readonly = state.admin.role !== "owner";

        view.innerHTML =
            '<div class="page-head"><div><h2>Church Information</h2><p>These verified details appear across the public website. Only an owner administrator can change them.</p></div>' +
            '<div class="page-actions"><a class="button button-ghost" href="/about.html" target="_blank" rel="noopener">' +
            icon("external") +
            " View About page</a>" +
            (readonly ? "" : '<button class="button button-primary" type="submit" form="church-form">' + icon("check") + " Save changes</button>") +
            "</div></div>" +
            (readonly
                ? '<div class="alert alert-info">' + icon("lock") + "<span>Your editor account can view these details but not change them. Ask an owner administrator for updates.</span></div>"
                : "") +
            '<form id="church-form"><div class="settings-grid">' +
            CHURCH_SECTIONS.map(function (section) {
                return (
                    '<section class="card"><div class="card-head"><h3>' +
                    esc(section.title) +
                    '</h3></div><div class="card-body"><div class="form-grid">' +
                    section.fields.map(function (field) { return fieldHtml(field, settings); }).join("") +
                    "</div></div></section>"
                );
            }).join("") +
            "</div>" +
            (readonly ? "" : '<div style="margin-top:20px;display:flex;justify-content:flex-end"><button class="button button-primary" type="submit">' + icon("check") + " Save all changes</button></div>") +
            "</form>";

        if (readonly) {
            $$("#church-form input, #church-form textarea, #church-form select").forEach(function (input) {
                input.disabled = true;
            });
            return;
        }

        bindImageFields(view);
        bindYouTubeField(view, "church");

        view.querySelector("#church-form").addEventListener("submit", async function (event) {
            event.preventDefault();

            const body = {};

            CHURCH_SECTIONS.forEach(function (section) {
                section.fields.forEach(function (field) {
                    const input = view.querySelector('[name="' + field.name + '"]');

                    if (input) {
                        body[field.name] = input.value;
                    }
                });
            });

            const button = view.querySelector('button[type="submit"][form="church-form"]');
            button.disabled = true;
            button.textContent = "Saving\u2026";

            try {
                await api("/settings", { method: "PATCH", body: body });
                state.overview = null;
                toast("Church information saved", "success", "The website shows it within a minute.");
            } catch (error) {
                toast("Could not save", "error", error.message);
            } finally {
                button.disabled = false;
                button.innerHTML = icon("check") + " Save all changes";
            }
        });
    }

    /* =====================================================
       ADMINISTRATORS
       ===================================================== */

    async function renderAdmins() {
        const view = $("#view");
        const vs = getViewState("admins");

        view.innerHTML =
            '<div class="page-head"><div><h2>Administrators</h2><p>People who can sign in to this dashboard. Owners can manage giving, church information and other administrators.</p></div>' +
            '<div class="page-actions"><button class="button button-primary" type="button" data-new-admin>' +
            icon("plus") +
            " Add administrator</button></div></div>" +
            '<section class="card"><div data-admin-table><div class="card-body"><div class="skeleton-row"><span class="skeleton thumb"></span><span class="skeleton bar" style="max-width:280px"></span></div></div></div></section>';

        view.querySelector("[data-new-admin]").addEventListener("click", function () {
            openAdminForm(null);
        });

        let admins = [];

        try {
            const data = await api("/admins");
            admins = data.admins || [];
        } catch (error) {
            view.querySelector("[data-admin-table]").innerHTML =
                '<div class="empty"><span class="empty-icon">' +
                icon("alert", 26) +
                "</span><h3>Could not load administrators</h3><p>" +
                esc(error.message) +
                "</p></div>";
            return;
        }

        vs.items = admins;

        view.querySelector("[data-admin-table]").innerHTML =
            '<div class="table-wrap"><table class="data"><thead><tr><th>Administrator</th><th>Role</th><th>Last sign-in</th><th>Status</th><th style="text-align:right">Actions</th></tr></thead><tbody>' +
            admins
                .map(function (admin) {
                    return (
                        "<tr><td><div class=\"cell-title\"><span class=\"user-avatar\" style=\"background:#F3E9D5;color:#8D6B2F\">" +
                        esc(initials(admin.name || admin.email)) +
                        '</span><div><strong>' +
                        esc(admin.name) +
                        "</strong><span>" +
                        esc(admin.email) +
                        (admin.id === state.admin.id ? " \u00b7 you" : "") +
                        "</span></div></div></td><td><span class=\"badge-soft\">" +
                        esc(admin.role) +
                        "</span></td><td>" +
                        esc(admin.last_login_at ? relativeTime(admin.last_login_at) : "Never") +
                        "</td><td>" +
                        (admin.is_active
                            ? '<span class="status status-published">active</span>'
                            : '<span class="status status-archived">disabled</span>') +
                        '</td><td><div class="row-actions">' +
                        '<button class="icon-button" type="button" data-edit-admin="' +
                        esc(admin.id) +
                        '" aria-label="Edit">' +
                        icon("edit") +
                        "</button>" +
                        (admin.id === state.admin.id
                            ? ""
                            : '<button class="icon-button danger" type="button" data-delete-admin="' +
                              esc(admin.id) +
                              '" aria-label="Delete">' +
                              icon("trash") +
                              "</button>") +
                        "</div></td></tr>"
                    );
                })
                .join("") +
            "</tbody></table></div>";

        $$("[data-edit-admin]", view).forEach(function (button) {
            button.addEventListener("click", function () {
                const admin = admins.find(function (item) {
                    return item.id === button.getAttribute("data-edit-admin");
                });
                openAdminForm(admin);
            });
        });

        $$("[data-delete-admin]", view).forEach(function (button) {
            button.addEventListener("click", async function () {
                const admin = admins.find(function (item) {
                    return item.id === button.getAttribute("data-delete-admin");
                });

                const ok = await confirmAction({
                    title: "Delete administrator?",
                    message: admin.name + " (" + admin.email + ") will lose access immediately.",
                    confirmLabel: "Delete account"
                });

                if (!ok) {
                    return;
                }

                try {
                    await api("/admins/" + admin.id, { method: "DELETE" });
                    toast("Administrator deleted", "success");
                    renderAdmins();
                } catch (error) {
                    toast("Could not delete", "error", error.message);
                }
            });
        });
    }

    function openAdminForm(admin) {
        const isEdit = Boolean(admin);
        const panel = openModal({
            title: isEdit ? "Edit administrator" : "Add administrator",
            size: "sm",
            body:
                '<form id="admin-form" novalidate>' +
                '<div class="field"><label for="admin-name">Full name</label><input class="input" id="admin-name" required value="' +
                esc(admin ? admin.name : "") +
                '"></div>' +
                '<div class="field"><label for="admin-email">Email address</label><input class="input" id="admin-email" type="email" required ' +
                (isEdit ? "disabled" : "") +
                ' value="' +
                esc(admin ? admin.email : "") +
                '"></div>' +
                '<div class="field"><label for="admin-role">Role</label><select class="select" id="admin-role">' +
                '<option value="editor"' +
                (admin && admin.role === "editor" ? " selected" : "") +
                ">Editor - content only</option>" +
                '<option value="owner"' +
                (admin && admin.role === "owner" ? " selected" : "") +
                ">Owner - full access</option></select></div>" +
                '<div class="field"><label for="admin-password">' +
                (isEdit ? "Reset password (optional)" : "Temporary password") +
                '</label><input class="input" id="admin-password" type="password" autocomplete="new-password" ' +
                (isEdit ? "" : "required") +
                '><p class="help">12+ characters with upper and lower case, a number and a symbol. ' +
                (isEdit ? "Leave blank to keep the current password." : "They will be asked to change it at first sign-in.") +
                "</p></div>" +
                (isEdit
                    ? '<div class="field"><div class="checkbox-row"><input type="checkbox" id="admin-active" ' +
                      (admin.is_active ? "checked" : "") +
                      '><label for="admin-active">Account is active</label></div></div>'
                    : "") +
                "</form>",
            footer:
                (isEdit
                    ? '<button class="button button-danger-ghost" type="button" data-reset-sessions>' +
                      icon("lock") +
                      " Sign out everywhere</button>"
                    : "") +
                '<button class="button button-ghost" type="button" data-cancel>Cancel</button>' +
                '<button class="button button-primary" type="submit" form="admin-form">Save</button>'
        });

        panel.querySelector("[data-cancel]").addEventListener("click", function () {
            closeModal();
        });

        if (isEdit) {
            panel.querySelector("[data-reset-sessions]").addEventListener("click", async function () {
                const ok = await confirmAction({
                    title: "Sign out everywhere?",
                    message: "Every open dashboard session for " + admin.email + " will end immediately.",
                    confirmLabel: "Sign out",
                    danger: false
                });

                if (!ok) {
                    return;
                }

                try {
                    await api("/admins/" + admin.id, { method: "PATCH", body: { revokeSessions: true } });
                } catch (error) {
                    toast("Could not end the sessions", "error", error.message);
                    return;
                }

                toast("Sessions ended", "success", "They will need to sign in again.");
                closeModal();
                renderAdmins();
            });
        }

        panel.querySelector("#admin-form").addEventListener("submit", async function (event) {
            event.preventDefault();

            const name = panel.querySelector("#admin-name").value.trim();
            const email = panel.querySelector("#admin-email").value.trim();
            const role = panel.querySelector("#admin-role").value;
            const password = panel.querySelector("#admin-password").value;

            if (!name || (!isEdit && !email)) {
                toast("Check the form", "error", "Name and email are required.");
                return;
            }

            const body = { name: name, role: role };

            if (password) {
                body.password = password;
            }

            if (isEdit) {
                body.is_active = panel.querySelector("#admin-active").checked;
            } else {
                body.email = email;
                body.password = password;
            }

            try {
                if (isEdit) {
                    await api("/admins/" + admin.id, { method: "PATCH", body: body });
                } else {
                    await api("/admins", { method: "POST", body: body });
                }

                closeModal();
                toast(isEdit ? "Administrator updated" : "Administrator added", "success");
                renderAdmins();
            } catch (error) {
                toast("Could not save", "error", error.message);
            }
        });
    }

    /* =====================================================
       SETTINGS
       ===================================================== */

    function renderSettings() {
        const view = $("#view");

        view.innerHTML =
            '<div class="page-head"><div><h2>Settings</h2><p>Your account and the status of the content service.</p></div></div>' +
            '<div class="settings-grid">' +
            '<section class="card"><div class="card-head"><h3>Your account</h3></div><div class="card-body">' +
            '<div class="definition-list"><div><dt>Name</dt><dd>' +
            esc(state.admin.name || "-") +
            "</dd></div><div><dt>Email</dt><dd>" +
            esc(state.admin.email) +
            "</dd></div><div><dt>Role</dt><dd>" +
            esc(state.admin.role) +
            '</dd></div></div><div style="margin-top:18px"><button class="button button-ghost" type="button" data-change-password>' +
            icon("lock") +
            " Change password</button></div></div></section>" +
            '<section class="card"><div class="card-head"><h3>System</h3></div><div class="card-body">' +
            '<div class="definition-list"><div><dt>Content database</dt><dd>' +
            esc(state.database === "supabase" ? "Supabase" : state.database === "local" ? "Local development store" : "Not configured") +
            "</dd></div><div><dt>Dashboard address</dt><dd>" +
            esc(window.location.host) +
            "</dd></div><div><dt>Public website</dt><dd>Published content only</dd></div></div>" +
            '<div class="alert alert-info" style="margin-top:18px;margin-bottom:0">' +
            icon("info") +
            "<span>Drafts and archived items never reach the public website. Publishing takes effect within a minute.</span></div>" +
            "</div></section></div>" +
            '<section class="card"><div class="card-head"><h3>Other pages</h3></div><div class="card-body"><div class="quick-grid">' +
            quickLink("/watch-events.html", "calendar", "Watch & Events", "Events, sermons and services") +
            quickLink("/giving.html", "naira", "Giving page", "Bank accounts") +
            quickLink("/faq.html", "help", "FAQ page", "Questions and answers") +
            quickLink("/contacts.html", "church", "Contact page", "Phone, email and map") +
            "</div></div></section>";

        view.querySelector("[data-change-password]").addEventListener("click", function () {
            openPasswordModal(false);
        });
    }

    function quickLink(href, iconName, title, subtitle) {
        return (
            '<a class="quick-action" href="' +
            esc(href) +
            '" target="_blank" rel="noopener">' +
            icon(iconName, 19) +
            "<span><strong>" +
            esc(title) +
            "</strong><span>" +
            esc(subtitle) +
            "</span></span></a>"
        );
    }

    /* =====================================================
       ROUTER
       ===================================================== */

    function currentRouteFromHash() {
        const match = /^#\/([a-z-]+)/.exec(window.location.hash);
        const route = match ? match[1] : "dashboard";

        return PAGE_META[route] ? route : "dashboard";
    }

    async function renderRoute() {
        if (!state.admin) {
            return;
        }

        state.route = currentRouteFromHash();

        const allowed =
            state.route === "admins" && state.admin.role !== "owner"
                ? "dashboard"
                : state.route === "giving" && state.admin.role !== "owner"
                  ? "dashboard"
                  : state.route;

        if (allowed !== state.route) {
            toast("Owner access only", "info", "That section is limited to the owner account.");
            navigate(allowed);
            return;
        }

        state.route = allowed;
        markActiveNav();

        try {
            if (state.route === "dashboard") {
                await renderDashboard();
            } else if (state.route === "church") {
                await renderChurch();
            } else if (state.route === "admins") {
                await renderAdmins();
            } else if (state.route === "settings") {
                renderSettings();
            } else if (state.route === "giving") {
                await renderResource("giving");
            } else if (RESOURCES[state.route]) {
                await renderResource(state.route);
            } else {
                navigate("dashboard");
            }
        } catch (error) {
            $("#view").innerHTML =
                '<div class="card"><div class="empty"><span class="empty-icon">' +
                icon("alert", 26) +
                "</span><h3>Something went wrong</h3><p>" +
                esc(error.message) +
                '</p><button class="button button-primary" type="button" data-retry>Try again</button></div></div>';

            const retry = $("#view [data-retry]");

            if (retry) {
                retry.addEventListener("click", renderRoute);
            }
        }
    }

    function loadOverview(quiet) {
        return api("/overview")
            .then(function (data) {
                state.overview = data;
                state.counts = {
                    events: data.counts.events.total,
                    slides: data.counts.slides.total,
                    media: data.counts.media.total,
                    announcements: data.counts.announcements.total,
                    faqs: data.counts.faqs.total,
                    services: data.counts.services.total,
                    gallery: data.counts.gallery.total,
                    giving: data.counts.giving.total
                };
                renderSidebar();
                markActiveNav();
            })
            .catch(function (error) {
                if (!quiet) {
                    toast("Could not refresh counts", "error", error.message);
                }
            });
    }

    /* =====================================================
       BOOT
       ===================================================== */

    function bindShell() {
        $("#login-form").addEventListener("submit", login);

        $("#menu-button").addEventListener("click", function () {
            $("#app").classList.add("nav-open");
        });

        $("#overlay").addEventListener("click", closeMobileNav);

        $("#collapse-toggle").addEventListener("click", function () {
            const app = $("#app");
            app.classList.toggle("is-collapsed");
            localStorage.setItem("pt_admin_collapsed", app.classList.contains("is-collapsed") ? "1" : "0");
        });

        document.addEventListener("click", function (event) {
            const logoutButton = event.target.closest('[data-action="logout"]');

            if (logoutButton) {
                logout();
            }
        });

        window.addEventListener("hashchange", renderRoute);

        // Auto-dismiss the "session ended" message once the visitor types.
        $("#login-screen").addEventListener("input", function () {
            $("#login-error").hidden = true;
        });
    }

    async function boot() {
        bindShell();

        $$(".topbar-link").forEach(function (link) {
            link.href = publicUrl("/");
        });

        if (localStorage.getItem("pt_admin_collapsed") === "1") {
            $("#app").classList.add("is-collapsed");
        }

        try {
            const data = await api("/session", { quiet: true });
            state.admin = data.admin;
            state.csrf = data.csrfToken;
            state.database = data.database;
            startApp();
            loadOverview(true);
            renderRoute();
        } catch (error) {
            showLogin(
                error.status === 503
                    ? error.message
                    : ""
            );
        }
    }

    boot();
})();
