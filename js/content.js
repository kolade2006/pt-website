"use strict";

/*
 * Public content runtime.
 *
 * Fetches published content from /api/content and enhances the static HTML.
 * If the request fails, times out or returns an unexpected shape, every page
 * keeps the content that is already in the HTML. Nothing here removes the
 * fallback before a usable response has arrived.
 */

(function () {
    var CONTENT_URL = "/api/content";
    var REQUEST_TIMEOUT = 6000;

    window.PT_CONTENT_DATA = null;

    /* ------------------------------------------------------------------ */
    /* Small DOM helpers                                                   */
    /* ------------------------------------------------------------------ */

    function make(tag, className, text) {
        var node = document.createElement(tag);

        if (className) {
            node.className = className;
        }

        if (text !== undefined && text !== null) {
            node.textContent = String(text);
        }

        return node;
    }

    function clear(node) {
        while (node.firstChild) {
            node.removeChild(node.firstChild);
        }
    }

    function text(value) {
        return typeof value === "string" ? value.trim() : "";
    }

    function safeUrl(value) {
        var url = text(value);

        if (!url) {
            return "";
        }

        if (url.charAt(0) === "/" || /^https?:\/\//i.test(url)) {
            return url;
        }

        return "";
    }

    function safeLinkUrl(value) {
        var url = safeUrl(value);

        if (url) {
            return url;
        }

        if (/^(mailto|tel):/i.test(text(value))) {
            return text(value);
        }

        return "";
    }

    function setText(selector, value, root) {
        var node = (root || document).querySelector(selector);
        var clean = text(value);

        if (node && clean) {
            node.textContent = clean;
        }
    }

    function setLink(selector, href, label, root) {
        var node = (root || document).querySelector(selector);
        var url = safeLinkUrl(href);

        if (!node || !url) {
            return;
        }

        node.setAttribute("href", url);

        if (label) {
            node.textContent = label;
        }
    }

    function setImage(node, src, alt) {
        var url = safeUrl(src);

        if (!node || !url) {
            return;
        }

        node.setAttribute("src", url);

        if (alt !== undefined) {
            node.setAttribute("alt", text(alt));
        }
    }

    function paragraphs(container, value, className) {
        var blocks = text(value).split(/\n\s*\n/).filter(Boolean);

        clear(container);

        blocks.forEach(function (block) {
            container.appendChild(make("p", className || "", block));
        });
    }

    function telHref(phone) {
        return "tel:" + text(phone).replace(/[^+\d]/g, "");
    }

    function whatsappHref(number) {
        var digits = text(number).replace(/\D/g, "");

        return digits ? "https://wa.me/" + digits : "";
    }

    /* ------------------------------------------------------------------ */
    /* Settings                                                            */
    /* ------------------------------------------------------------------ */

    function socialTarget(link) {
        var label = text(link.getAttribute("aria-label")) + " " + text(link.textContent);

        if (/youtube/i.test(label)) {
            return "youtube_url";
        }

        if (/instagram/i.test(label)) {
            return "instagram_url";
        }

        if (/facebook/i.test(label)) {
            return "facebook_url";
        }

        return "";
    }

    function applySocial(settings) {
        document.querySelectorAll(".social-links a, .footer-social a, .contact-social a").forEach(function (link) {
            var key = socialTarget(link);
            var url = safeUrl(settings[key]);

            if (key && url) {
                link.setAttribute("href", url);
            }
        });
    }

    function applyContactDetails(settings) {
        var phone = text(settings.phone);
        var email = text(settings.email);
        var address = [text(settings.address_line1), text(settings.address_line2)]
            .filter(Boolean)
            .join(", ");

        document.querySelectorAll(".contact-detail").forEach(function (detail) {
            var heading = detail.querySelector("h4");
            var title = heading ? text(heading.textContent).toLowerCase() : "";

            if (title.indexOf("location") !== -1 && address) {
                var location = detail.querySelector("p");

                if (location) {
                    location.textContent = address + ".";
                }

                var directions = detail.querySelector(".contact-directions");

                if (directions) {
                    directions.setAttribute(
                        "href",
                        "https://www.google.com/maps/dir/?api=1&destination=" +
                            encodeURIComponent("RCCG Praise Tabernacle Ogombo, " + address)
                    );
                }
            }

            if (title.indexOf("telephone") !== -1) {
                var call = detail.querySelector('a[href^="tel:"]');

                if (call && phone) {
                    call.setAttribute("href", telHref(phone));
                    call.textContent = phone;
                }

                var chat = detail.querySelector('a[href*="wa.me"]');

                if (chat && settings.whatsapp) {
                    chat.setAttribute("href", whatsappHref(settings.whatsapp));
                }
            }

            if (title.indexOf("email") !== -1 && email) {
                var mail = detail.querySelector('a[href^="mailto:"]');

                if (mail) {
                    mail.setAttribute("href", "mailto:" + email);
                    mail.textContent = email;
                }
            }

            if (title.indexOf("office") !== -1 && settings.office_hours) {
                var hours = detail.querySelector("p");

                if (hours) {
                    hours.textContent = text(settings.office_hours) + ".";
                }
            }
        });
    }

    function applySettings(settings) {
        if (!settings) {
            return;
        }

        var name = text(settings.church_name);
        var tagline = text(settings.tagline);
        var phone = text(settings.phone);
        var email = text(settings.email);
        var address = [text(settings.address_line1), text(settings.address_line2)]
            .filter(Boolean)
            .join(", ");

        if (name) {
            document.querySelectorAll(".brand-text h1, .footer-brand-identity h2").forEach(function (node) {
                node.textContent = name;
            });
        }

        if (tagline) {
            document.querySelectorAll(".brand-text span, .footer-brand-identity p").forEach(function (node) {
                node.textContent = tagline;
            });
        }

        document.querySelectorAll(".church-logo, .footer-logo").forEach(function (image) {
            setImage(image, settings.logo_url, image.getAttribute("alt") || "");
        });

        if (address) {
            document.querySelectorAll(".footer-address > span:last-child").forEach(function (node) {
                node.textContent = address + ".";
            });
        }

        if (phone) {
            document.querySelectorAll('.footer-contact a[href^="tel:"]').forEach(function (link) {
                link.setAttribute("href", telHref(phone));
                link.textContent = phone;
            });
        }

        if (email) {
            document.querySelectorAll('.footer-contact a[href^="mailto:"]').forEach(function (link) {
                link.setAttribute("href", "mailto:" + email);
                link.textContent = email;
            });
        }

        if (settings.office_hours) {
            document.querySelectorAll(".footer-contact p").forEach(function (node) {
                node.textContent = "Office hours: " + text(settings.office_hours);
            });
        }

        if (phone) {
            setLink(".faq-aside-phone", telHref(phone), phone);
        }

        if (email) {
            setLink(".faq-aside-mail", "mailto:" + email, email);
        }

        if (settings.office_hours) {
            setText(".faq-aside-hours", "Office hours: " + text(settings.office_hours));
        }

        document.querySelectorAll('.contact-form-note a[href^="mailto:"]').forEach(function (link) {
            if (email) {
                link.setAttribute("href", "mailto:" + email);
                link.textContent = email;
            }
        });

        applySocial(settings);
        applyContactDetails(settings);

        var youtube = safeUrl(settings.youtube_url);

        if (youtube) {
            document.querySelectorAll(".nav-button, .watch-section .button, .online-section .button").forEach(function (link) {
                link.setAttribute("href", youtube);
            });
        }

        if (settings.scripture_verse) {
            setText(".scripture-verse", settings.scripture_verse);
        }

        if (settings.scripture_reference) {
            var reference = document.querySelector(".scripture-reference");

            if (reference) {
                var parts = text(settings.scripture_reference).match(/^(.*?)\s*\(([^)]+)\)\s*$/);

                clear(reference);

                if (parts) {
                    reference.appendChild(document.createTextNode(parts[1] + " "));
                    reference.appendChild(make("span", "", parts[2]));
                } else {
                    reference.textContent = text(settings.scripture_reference);
                }
            }
        }
    }

    /* ------------------------------------------------------------------ */
    /* Carousel slides                                                     */
    /* ------------------------------------------------------------------ */

    function renderSlides(track, slides) {
        var usable = slides.filter(function (slide) {
            return safeUrl(slide.image_url);
        });

        if (!usable.length) {
            return false;
        }

        clear(track);

        usable.forEach(function (slide, index) {
            var article = make("article", "carousel-slide");
            var title = text(slide.title);
            var label = "Slide " + (index + 1) + " of " + usable.length;

            if (title) {
                label += ": " + title;
            }

            article.setAttribute("aria-roledescription", "slide");
            article.setAttribute("aria-label", label);

            var poster = make("div", "carousel-poster");
            var background = make("img", "carousel-poster-bg");
            var foreground = make("img", "carousel-poster-fg");
            var imageUrl = safeUrl(slide.image_url);

            background.setAttribute("src", imageUrl);
            background.setAttribute("alt", "");
            background.setAttribute("aria-hidden", "true");

            foreground.setAttribute("src", imageUrl);
            foreground.setAttribute("alt", text(slide.alt_text) || title || "Church event photograph");

            poster.appendChild(background);
            poster.appendChild(foreground);
            article.appendChild(poster);

            var ctaUrl = safeUrl(slide.cta_url);
            var subtitle = text(slide.subtitle);

            if (title || subtitle || (ctaUrl && text(slide.cta_label))) {
                var caption = make("div", "carousel-caption");

                if (title) {
                    caption.appendChild(make("p", "carousel-caption-title", title));
                }

                if (subtitle) {
                    caption.appendChild(make("p", "carousel-caption-subtitle", subtitle));
                }

                if (ctaUrl && text(slide.cta_label)) {
                    var cta = make("a", "carousel-caption-cta", text(slide.cta_label));
                    cta.setAttribute("href", ctaUrl);

                    if (/^https?:\/\//i.test(ctaUrl)) {
                        cta.setAttribute("target", "_blank");
                        cta.setAttribute("rel", "noopener noreferrer");
                    }

                    caption.appendChild(cta);
                }

                article.appendChild(caption);
            }

            track.appendChild(article);
        });

        return true;
    }

    /* ------------------------------------------------------------------ */
    /* Services                                                            */
    /* ------------------------------------------------------------------ */

    function renderServices(container, services) {
        if (!services.length) {
            return;
        }

        var groups = [
            { key: "sunday", label: "Sunday" },
            { key: "weekday", label: "Weekdays" },
            { key: "special", label: "Special Services" }
        ];

        clear(container);

        groups.forEach(function (group) {
            var items = services
                .filter(function (service) {
                    return service.category === group.key;
                })
                .sort(function (a, b) {
                    return (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0);
                });

            if (!items.length) {
                return;
            }

            var article = make("article", "service-category");

            article.appendChild(make("span", "service-rule"));
            article.lastChild.setAttribute("aria-hidden", "true");
            article.appendChild(make("h3", "", group.label));

            var list = make("ul", "service-list");

            items.forEach(function (service) {
                var item = make("li");
                var name = make("span", "service-name", service.name);
                var separator = make("span", "service-separator", "–");
                var day = text(service.day_label);
                var timeLabel = text(service.time_label);

                separator.setAttribute("aria-hidden", "true");

                if (group.key === "weekday" && day) {
                    timeLabel = day.slice(0, 3) + ", " + timeLabel;
                } else if (group.key === "special" && day) {
                    timeLabel = day + ", " + timeLabel;
                }

                item.appendChild(name);
                item.appendChild(separator);
                item.appendChild(make("span", "service-time", timeLabel));

                list.appendChild(item);
            });

            article.appendChild(list);

            var notes = items
                .map(function (service) {
                    return text(service.note) || text(service.description);
                })
                .filter(function (note, index, all) {
                    return note && all.indexOf(note) === index;
                });

            if (notes.length) {
                article.appendChild(make("p", "service-note", notes.join(" ")));
            }

            container.appendChild(article);
        });
    }

    /* ------------------------------------------------------------------ */
    /* Pastors                                                             */
    /* ------------------------------------------------------------------ */

    function renderPastors(container, pastors) {
        if (!pastors.length) {
            return;
        }

        clear(container);

        pastors.forEach(function (pastor) {
            var article = make("article", "pastor-profile");
            var photo = make("div", "pastor-photo");
            var imageUrl = safeUrl(pastor.photo_url);

            if (imageUrl) {
                var image = make("img");
                image.setAttribute("src", imageUrl);
                image.setAttribute("alt", text(pastor.name) + ", " + text(pastor.role) + " of RCCG Praise Tabernacle Ogombo");
                image.setAttribute("loading", "lazy");
                photo.appendChild(image);
            } else {
                var placeholder = make("div", "pastor-photo-placeholder");
                var icon = make("span", "pastor-photo-icon", "✦");

                icon.setAttribute("aria-hidden", "true");
                placeholder.setAttribute("role", "img");
                placeholder.setAttribute("aria-label", "Photograph of " + text(pastor.name) + " to be added");
                placeholder.appendChild(icon);
                placeholder.appendChild(make("span", "", "Photo to be added"));
                photo.appendChild(placeholder);
            }

            var details = make("div", "pastor-details");

            if (pastor.role) {
                details.appendChild(make("p", "pastor-role", pastor.role));
            }

            details.appendChild(make("h3", "", pastor.name));

            if (pastor.bio) {
                details.appendChild(make("p", "pastor-bio", pastor.bio));
            }

            article.appendChild(photo);
            article.appendChild(details);
            container.appendChild(article);
        });
    }

    /* ------------------------------------------------------------------ */
    /* FAQ                                                                 */
    /* ------------------------------------------------------------------ */

    function renderFaqs(container, categories, faqs) {
        if (!faqs.length) {
            return;
        }

        clear(container);

        var order = {};

        categories.forEach(function (category, index) {
            order[category.id] = index;
        });

        var groups = [];

        faqs.forEach(function (faq) {
            var name = text(faq.category);
            var group = groups.filter(function (item) {
                return item.name === name;
            })[0];

            if (!group) {
                group = { name: name, items: [] };
                groups.push(group);
            }

            group.items.push(faq);
        });

        groups.sort(function (a, b) {
            var aIndex = a.items[0] && order[a.items[0].category_id] !== undefined ? order[a.items[0].category_id] : 999;
            var bIndex = b.items[0] && order[b.items[0].category_id] !== undefined ? order[b.items[0].category_id] : 999;

            return aIndex - bIndex;
        });

        groups.forEach(function (group) {
            if (group.name) {
                container.appendChild(make("p", "faq-group-label", group.name));
            }

            group.items.forEach(function (faq) {
                var details = make("details", "faq-item");

                details.appendChild(make("summary", "", faq.question));

                var answer = make("div", "faq-answer");

                paragraphs(answer, faq.answer);
                details.appendChild(answer);
                container.appendChild(details);
            });
        });
    }

    /* ------------------------------------------------------------------ */
    /* Giving                                                              */
    /* ------------------------------------------------------------------ */

    function renderGiving(container, accounts) {
        if (!accounts.length) {
            return;
        }

        clear(container);

        accounts.forEach(function (account) {
            var card = make("article", "account-card");

            card.appendChild(make("p", "account-purpose", account.purpose));
            card.appendChild(make("p", "account-bank", account.bank_name));
            card.appendChild(make("p", "account-name", account.account_name));
            card.appendChild(make("p", "account-label", "Account number"));
            card.appendChild(make("p", "account-number", account.account_number));
            container.appendChild(card);
        });
    }

    function renderGivingNote(container, settings) {
        var note = text(settings.giving_note);

        if (!note || !container) {
            return;
        }

        clear(container);
        container.appendChild(make("p", "", note));

        var digits = text(settings.phone).replace(/\D/g, "");

        if (digits && note.replace(/\D/g, "").indexOf(digits) === -1 && text(settings.phone)) {
            var line = make("p", "", "If you would like to confirm any detail before transferring, please call the church on ");

            var call = make("a", "", settings.phone);
            call.setAttribute("href", telHref(settings.phone));

            line.appendChild(call);
            line.appendChild(document.createTextNode(" or send a message through our "));

            var contact = make("a", "", "contact page");
            contact.setAttribute("href", "contacts.html");

            line.appendChild(contact);
            line.appendChild(document.createTextNode("."));
            container.appendChild(line);
        }
    }

    /* ------------------------------------------------------------------ */
    /* House fellowships                                                   */
    /* ------------------------------------------------------------------ */

    function renderFellowships(container, fellowships) {
        if (!fellowships.length) {
            return;
        }

        clear(container);

        fellowships.forEach(function (fellowship) {
            var card = make("article", "fellowship-card");

            if (fellowship.is_online) {
                card.classList.add("fellowship-card-online");
            }

            card.appendChild(make("h3", "", fellowship.name));
            card.appendChild(make("p", "fellowship-address", fellowship.is_online ? "Online" : fellowship.address));

            if (fellowship.leader) {
                card.appendChild(make("p", "fellowship-leader", fellowship.leader));
            }

            var phone = text(fellowship.phone);

            if (phone) {
                var call = make("a", "fellowship-phone", phone);
                call.setAttribute("href", telHref(phone));
                card.appendChild(call);
            }

            if (fellowship.notes) {
                card.appendChild(make("p", "fellowship-note", fellowship.notes));
            }

            container.appendChild(card);
        });
    }

    /* ------------------------------------------------------------------ */
    /* Events                                                              */
    /* ------------------------------------------------------------------ */

    function formatEventDate(event) {
        if (!event.starts_at) {
            return "";
        }

        var date = new Date(event.starts_at);

        if (Number.isNaN(date.getTime())) {
            return "";
        }

        var options = {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
            timeZone: "Africa/Lagos"
        };

        var formatted = date.toLocaleDateString("en-GB", options);

        if (event.all_day) {
            return formatted;
        }

        var time = date.toLocaleTimeString("en-GB", {
            hour: "numeric",
            minute: "2-digit",
            hour12: true,
            timeZone: "Africa/Lagos"
        });

        return formatted + " · " + time;
    }

    function renderEvents(container, events) {
        if (!events.length) {
            return;
        }

        clear(container);

        events.forEach(function (event) {
            var card = make("article", "event-card");
            var poster = safeUrl(event.poster_url);

            if (poster) {
                var image = make("img", "event-card-poster");
                image.setAttribute("src", poster);
                image.setAttribute("alt", "Poster for " + text(event.title));
                image.setAttribute("loading", "lazy");
                card.appendChild(image);
            }

            card.appendChild(make("p", "event-category", "UPCOMING EVENT"));
            card.appendChild(make("h3", "", event.title));

            var when = formatEventDate(event);

            if (when) {
                card.appendChild(make("p", "event-detail", when));
            }

            if (event.description) {
                card.appendChild(make("p", "", event.description));
            }

            if (event.venue) {
                card.appendChild(make("p", "event-venue", event.venue));
            }

            container.appendChild(card);
        });
    }

    /* ------------------------------------------------------------------ */
    /* Announcements                                                       */
    /* ------------------------------------------------------------------ */

    function renderAnnouncements(section, container, announcements) {
        if (!announcements.length) {
            return;
        }

        clear(container);

        announcements.forEach(function (announcement) {
            var card = make("article", "announcement-card");

            if (announcement.is_pinned) {
                card.classList.add("is-pinned");
            }

            if (announcement.is_pinned) {
                card.appendChild(make("p", "announcement-badge", "PINNED"));
            }

            card.appendChild(make("h3", "", announcement.title));

            var body = make("div", "announcement-body");

            paragraphs(body, announcement.body);
            card.appendChild(body);
            container.appendChild(card);
        });

        section.hidden = false;
    }

    /* ------------------------------------------------------------------ */
    /* Gallery                                                             */
    /* ------------------------------------------------------------------ */

    function renderGallery(section, container, images) {
        if (!images.length) {
            return;
        }

        clear(container);

        images.forEach(function (item) {
            var url = safeUrl(item.image_url);

            if (!url) {
                return;
            }

            var figure = make("figure", "gallery-item");
            var image = make("img");

            image.setAttribute("src", url);
            image.setAttribute("alt", text(item.caption) || "Church life photograph");
            image.setAttribute("loading", "lazy");
            figure.appendChild(image);

            if (item.caption) {
                figure.appendChild(make("figcaption", "", item.caption));
            }

            container.appendChild(figure);
        });

        if (container.children.length) {
            section.hidden = false;
        }
    }

    /* ------------------------------------------------------------------ */
    /* About text                                                          */
    /* ------------------------------------------------------------------ */

    function applyAbout(settings) {
        if (!settings) {
            return;
        }

        var intro = document.querySelector("[data-cms-about-intro]");

        if (intro && settings.about_intro) {
            clear(intro);
            paragraphs(intro, settings.about_intro);
        }

        var vision = document.querySelector("[data-cms-vision]");

        if (vision && settings.vision) {
            vision.textContent = text(settings.vision);
        }

        var mission = document.querySelector("[data-cms-mission]");

        if (mission && settings.mission) {
            mission.textContent = text(settings.mission);
        }
    }

    /* ------------------------------------------------------------------ */
    /* Apply everything                                                    */
    /* ------------------------------------------------------------------ */

    function apply(data) {
        var settings = data.settings || {};

        applySettings(settings);
        applyAbout(settings);

        document.querySelectorAll("[data-cms-slides]").forEach(function (track) {
            if (Array.isArray(data.slides)) {
                renderSlides(track, data.slides);
            }
        });

        document.querySelectorAll("[data-cms-services]").forEach(function (container) {
            if (Array.isArray(data.services)) {
                renderServices(container, data.services);
            }
        });

        document.querySelectorAll("[data-cms-pastors]").forEach(function (container) {
            if (Array.isArray(data.pastors)) {
                renderPastors(container, data.pastors);
            }
        });

        document.querySelectorAll("[data-cms-faqs]").forEach(function (container) {
            if (Array.isArray(data.faqs)) {
                renderFaqs(container, data.faqCategories || [], data.faqs);
            }
        });

        document.querySelectorAll("[data-cms-giving]").forEach(function (container) {
            if (Array.isArray(data.giving)) {
                renderGiving(container, data.giving);
            }
        });

        document.querySelectorAll("[data-cms-giving-note]").forEach(function (container) {
            renderGivingNote(container, settings);
        });

        document.querySelectorAll("[data-cms-fellowships]").forEach(function (container) {
            if (Array.isArray(data.fellowships)) {
                renderFellowships(container, data.fellowships);

                var heading = document.querySelector("[data-cms-fellowship-heading]");

                if (heading && data.fellowships.length) {
                    var numbers = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
                    var count = data.fellowships.length;
                    heading.textContent = (numbers[count] || count) + (count === 1 ? " Place to Belong" : " Places to Belong");
                }
            }
        });

        document.querySelectorAll("[data-cms-events]").forEach(function (container) {
            if (Array.isArray(data.events)) {
                renderEvents(container, data.events);
                container.hidden = container.children.length === 0;
            }
        });

        document.querySelectorAll("[data-cms-announcements]").forEach(function (container) {
            var section = container.closest("[data-cms-announcements-section]");

            if (section && Array.isArray(data.announcements)) {
                renderAnnouncements(section, container, data.announcements);
            }
        });

        document.querySelectorAll("[data-cms-gallery]").forEach(function (container) {
            var section = container.closest("[data-cms-gallery-section]");

            if (section && Array.isArray(data.gallery)) {
                renderGallery(section, container, data.gallery);
            }
        });
    }

    function fetchContent() {
        var controller = typeof AbortController === "function" ? new AbortController() : null;
        var timer = window.setTimeout(function () {
            if (controller) {
                controller.abort();
            }
        }, REQUEST_TIMEOUT);

        return fetch(CONTENT_URL, {
            headers: { Accept: "application/json" },
            credentials: "same-origin",
            signal: controller ? controller.signal : undefined
        })
            .then(function (response) {
                if (!response.ok) {
                    throw new Error("Content request failed with " + response.status);
                }

                return response.json();
            })
            .then(function (data) {
                if (!data || typeof data !== "object" || !data.settings) {
                    throw new Error("Content response was not usable.");
                }

                window.PT_CONTENT_DATA = data;
                apply(data);

                return data;
            })
            .catch(function (error) {
                console.warn("[content] Showing the built-in page content.", error);
                return null;
            })
            .finally(function () {
                window.clearTimeout(timer);
            });
    }

    window.PT_CONTENT_READY = fetchContent();
})();
