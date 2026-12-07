"use strict";

/*
 * Seeds the CMS with the church's own verified content.
 *
 *   npm run seed
 *
 * The script is safe to run more than once: a table that already holds rows is
 * left untouched, so it can never overwrite edits made in the dashboard.
 * Nothing here is invented; every value is taken from the approved content
 * register (content/content-register.md).
 */

require("./_env")();

const db = require("../api/_lib/db");

const SCRIPTURE_VERSE =
    "Ye have not chosen me, but I have chosen you, and ordained you, that ye should go and bring forth fruit, and that your fruit should remain: that whatsoever ye shall ask of the Father in my name, he may give it you.";

const SETTINGS = {
    id: 1,
    church_name: "Praise Tabernacle",
    tagline: "RCCG Ogombo, Lagos",
    address_line1: "Ogunremi Street, Ogombo",
    address_line2: "Eti-Osa, Lagos",
    phone: "+234 813 996 3392",
    whatsapp: "2348139963392",
    email: "rccgpraisetabernacleogombo1@gmail.com",
    office_hours: "Sundays, 8:00am \u2013 12:00pm",
    about_intro:
        "RCCG Praise Tabernacle, Ogombo is a place of intense worship, praise and joy. A place of His encounter.\n\nHere at RCCG Praise Tabernacle Ogombo, we are passionate about you being released into your destiny in God and built up in the image of Christ Jesus.\n\nIt is a place where everyone is transformed to take their place in the nation and in the world. Our church is one where the purpose is discovered, vision is received and destiny fulfilled.",
    about_history: "",
    vision:
        "Raising an exemplary company of believers globally to celebrate God's presence, to demonstrate His love, communicate His Word, cultivate His character and build His family.",
    mission:
        "At RCCG Praise Tabernacle Ogombo, our mission is to build a church with a strong spiritual atmosphere of worship, faith and purity, where every member is released into his or her destiny in God, built up in the image of Christ Jesus and taking the world for Christ.",
    scripture_verse: SCRIPTURE_VERSE,
    scripture_reference: "John 15:16 (KJV)",
    logo_url: "/image.png",
    giving_note:
        "Please use the account that matches the purpose of your gift, so that it reaches the right use. We do not collect payments online. If you would like to confirm any detail before transferring, please call the church on +234 813 996 3392.",
    youtube_url: "https://youtube.com/@praisetabernacleogombo",
    instagram_url: "https://www.instagram.com/rccgpraise_tabernacle",
    facebook_url: "https://www.facebook.com/rccgptogombo"
};

const SERVICES = [
    {
        name: "Early Risers \u2014 1st Service",
        category: "sunday",
        day_label: "Sunday",
        time_label: "8:00am \u2013 9:00am",
        sort_order: 1
    },
    {
        name: "Sunday School",
        category: "sunday",
        day_label: "Sunday",
        time_label: "9:00am \u2013 9:50am",
        note: "On combined service Sundays, Sunday School moves to 8:00am \u2013 8:50am.",
        sort_order: 2
    },
    {
        name: "Praise Service \u2014 2nd Service",
        category: "sunday",
        day_label: "Sunday",
        time_label: "10:00am \u2013 11:30am",
        sort_order: 3
    },
    {
        name: "Digging Deep",
        category: "weekday",
        day_label: "Tuesday",
        time_label: "6:30pm \u2013 7:30pm",
        description: "Bible study at The Olive Center.",
        sort_order: 1
    },
    {
        name: "Faith Clinic",
        category: "weekday",
        day_label: "Thursday",
        time_label: "6:30pm \u2013 7:30pm",
        description: "Prayer meeting at The Olive Center.",
        sort_order: 2
    },
    {
        name: "Thanksgiving Sunday",
        category: "special",
        day_label: "1st Sunday",
        time_label: "9:00am",
        note: "Thanksgiving Sunday is a combined morning service and replaces the two Sunday services.",
        sort_order: 1
    },
    {
        name: "Youths & Young Adults Sunday",
        category: "special",
        day_label: "3rd Sunday",
        time_label: "Both services",
        sort_order: 2
    },
    {
        name: "Holy Communion",
        category: "special",
        day_label: "1st Sunday",
        time_label: "5:00pm",
        sort_order: 3
    }
].map(function (row) {
    return { ...row, status: "published" };
});

const SLIDES = [
    {
        title: "Children Church Christmas Party",
        subtitle: "13 December 2026",
        image_url: "/assets/events/children-christmas-party-2026.jpg",
        alt_text:
            "Poster for the Children Church Christmas Party on 13 December 2026",
        sort_order: 1
    },
    {
        title: "Share Joy With Others",
        subtitle: "20 December 2026",
        image_url: "/assets/events/share-joy-with-others-2026.jpg",
        alt_text:
            "Poster for the Welfare Department Share Joy With Others outreach on 20 December 2026",
        sort_order: 2
    },
    {
        title: "Faith Clinic",
        subtitle: "Every Thursday, 6:30pm",
        image_url: "/assets/events/faith-clinic.jpg",
        alt_text:
            "Poster for Faith Clinic, which holds every Thursday at The Olive Center",
        sort_order: 3
    }
].map(function (row) {
    return { ...row, status: "published" };
});

const EVENTS = [
    {
        title: "Children Church Christmas Party",
        description:
            "A Christmas celebration for the children of Praise Tabernacle and their friends.",
        starts_at: "2026-12-13T08:00:00+01:00",
        all_day: false,
        poster_url: "/assets/events/children-christmas-party-2026.jpg",
        sort_order: 1,
        status: "published"
    },
    {
        title: "Share Joy With Others",
        description:
            "The Welfare Department's Christmas outreach to families in our community.",
        starts_at: "2026-12-20T00:00:00+01:00",
        all_day: true,
        poster_url: "/assets/events/share-joy-with-others-2026.jpg",
        sort_order: 2,
        status: "published"
    }
];

const MEDIA = [
    {
        youtube_id: "P45xzgpjUAI",
        title: "ARE YOU GOD\u2019S LIGHT|| PRAISE SERVICE SUNDAY 8TH NOVEMBER 2026 WITH PASTOR KAYODE AKINTOLU",
        published_on: "2026-11-08"
    },
    {
        youtube_id: "shQrRuTTGeo",
        title: "EXCELLENCE IN THE MARKET || FAMILY WEEKEND \u20135TH NOVEMBER 2026 WITH BRO CLETUS",
        published_on: "2026-11-05"
    },
    {
        youtube_id: "BQieGWpv9Mw",
        title: "THE REALITY OF DIVINE RELATION (2) || DIGGING DEEP SERVICE \u201327TH OCTOBER 2026 WITH PASTOR BAMIDELE",
        published_on: "2026-10-27"
    },
    {
        youtube_id: "pHZJLWGatbg",
        title: "WHOSE SERVANT ARE YOU || DIGGING DEEP SERVICE \u201310TH NOVEMBER 2026 WITH DCN. STEPHEN AIDEH",
        published_on: "2026-11-10"
    },
    {
        youtube_id: "jQzNJ7VvlH8",
        title: "DIVINE ASSISTANCE OVER RESISTANCE || FIRST SERVICE SUNDAY 8TH NOVEMBER 2026 WITH PASTOR BAMIDELE",
        published_on: "2026-11-08"
    },
    {
        youtube_id: "L--GXfH1WQM",
        title: "WALK IN HIS LIGHT AS HE IS IN THE LIGHT || DIGGING DEEP SERVICE \u20133RD NOVEMBER 2026 WITH DCNS.TESSY",
        published_on: "2026-11-03"
    },
    {
        youtube_id: "bmB9WQTVoXQ",
        title: "ACTIVATING YOUR POTENTIALS || NOVEMBER 2026 THANKSGIVING SERVICE WITH DADDY G.O",
        published_on: null
    },
    {
        youtube_id: "_n1bOxgZPPk",
        title: "DIVINE ALIGNMENT WITH THE RIGHT PEOPLE || FAITH CLINIC SERVICE \u2013 29TH OCTOBER 2026 WITH DCNS. TESSY",
        published_on: "2026-10-29"
    }
].map(function (row, index) {
    return {
        ...row,
        thumbnail_url: "",
        category: "service",
        sort_order: index + 1,
        status: "published"
    };
});

const FAQ_CATEGORIES = ["Sunday Services", "Visiting", "Giving & Fellowship", "Church Life"];

const FAQS = [
    {
        question: "What time are your Sunday services?",
        answer:
            "Our first service, Early Risers, holds from 8:00am to 9:00am. Sunday School follows from 9:00am to 9:50am, and our second service, Praise Service, holds from 10:00am to 11:30am.",
        category: "Sunday Services"
    },
    {
        question: "Where is the church?",
        answer:
            "We are on Ogunremi Street, Ogombo, Eti-Osa, Lagos. Our church building is called The Olive Center.",
        category: "Visiting"
    },
    {
        question: "What happens on a combined service Sunday?",
        answer:
            "On Thanksgiving Sunday, the first Sunday of the month, we hold one combined morning service from 9:00am to 11:30am. Sunday School moves earlier, to 8:00am \u2013 8:50am.",
        category: "Sunday Services"
    },
    {
        question: "Do you have children's church?",
        answer:
            "Yes. Children's church runs alongside our Sunday services for children aged 2 to 18, in five classes: Toddlers (2\u20134), Lower Primary (5\u20137), Upper Primary (8\u201310), Pre-Teens (11\u201313) and Teens (14\u201318).",
        category: "Church Life"
    },
    {
        question: "What are Digging Deep and Faith Clinic?",
        answer:
            "Digging Deep is our Bible study and holds on Tuesdays from 6:30pm to 7:30pm. Faith Clinic is our prayer meeting and holds on Thursdays from 6:30pm to 7:30pm. Both meet at The Olive Center.",
        category: "Church Life"
    },
    {
        question: "When is Holy Communion served?",
        answer: "Holy Communion holds on the first Sunday of every month at 5:00pm.",
        category: "Sunday Services"
    },
    {
        question: "How do I give?",
        answer:
            "You can give by direct bank transfer. Our Tithes and Offering, Building Project and Welfare account details are on the Giving page.",
        category: "Giving & Fellowship"
    },
    {
        question: "Do you have house fellowships?",
        answer:
            "Yes, we have seven house fellowship centres across Ogombo and Ajah, including one online centre. See the House Fellowships page for locations and leaders.",
        category: "Giving & Fellowship"
    },
    {
        question: "Do you stream your services live?",
        answer:
            "Not yet. We do not stream our services live at present, but messages and videos are published on our YouTube channel.",
        category: "Church Life"
    },
    {
        question: "How can I send a prayer request or a testimony?",
        answer:
            "Please email rccgpraisetabernacleogombo1@gmail.com, or use the form on our contact page.",
        category: "Visiting"
    },
    {
        question: "How can I contact the church?",
        answer:
            "Call or message us on +234 813 996 3392, or email rccgpraisetabernacleogombo1@gmail.com. Our office hours are Sundays, 8:00am to 12:00pm.",
        category: "Visiting"
    }
];

const GIVING = [
    {
        purpose: "Tithes and Offering",
        bank_name: "Zenith Bank plc",
        account_name: "RCCG Praise Tabernacle",
        account_number: "1015865372",
        sort_order: 1
    },
    {
        purpose: "Building Project",
        bank_name: "Zenith Bank plc",
        account_name: "RCCG Praise Tabernacle Project",
        account_number: "1016615945",
        sort_order: 2
    },
    {
        purpose: "Welfare",
        bank_name: "Zenith Bank",
        account_name: "Praise Tabernacle Welfare",
        account_number: "1228510456",
        sort_order: 3
    }
].map(function (row) {
    return { ...row, status: "published" };
});

const FELLOWSHIPS = [
    {
        name: "Living Water House Fellowship",
        address: "1, Apostle Fabuda Street, Greenland Estate II, Ogombo, Ajah, Lagos",
        leader: "Pastor Bamidele",
        phone: "0813 711 2580"
    },
    {
        name: "House of His Glory",
        address: "Rovers Estate, Owode, Ogombo, Ajah, Lagos",
        leader: "Bro. Adeleye",
        phone: "0905 732 0231"
    },
    {
        name: "Jubilee House Fellowship",
        address: "Road E, No. 2 Timidoyo Enclave, Alashela, Ogombo, Ajah, Lagos",
        leader: "Dcns. Okiki",
        phone: "0810 823 0288"
    },
    {
        name: "Mercy Seat House Fellowship",
        address: "10, Abdulrahmon Laderin Street, Oluaye Athena, Ogombo, Lagos",
        leader: "Dcn. Miracle",
        phone: "0903 667 4479"
    },
    {
        name: "Covenant House Fellowship",
        address: "13/15 Olive Garden Estate, Ogombo, Lagos",
        leader: "Bro. Aderemi",
        phone: "0802 981 3255"
    },
    {
        name: "Abundance House Fellowship",
        address: "18 Opiti Street, Ogombo, behind Deeper Life Church, Ogombo, Lagos",
        leader: "Sis. Oginni",
        phone: "0803 325 6110"
    },
    {
        name: "Double Portion House Fellowship",
        address: "Online",
        leader: "Pastor Elvis",
        phone: "",
        is_online: true,
        notes: "This centre meets online. Please contact the church office for details."
    }
].map(function (row, index) {
    return {
        ...row,
        is_online: Boolean(row.is_online),
        notes: row.notes || "",
        sort_order: index + 1,
        status: "published"
    };
});

const PASTORS = [
    {
        name: "Pastor Kayode Akintolu",
        role: "PASTOR IN CHARGE",
        photo_url: "/assets/pastors/pastor-kayode-akintolu.jpg"
    },
    {
        name: "Pastor Abimbola Akintolu",
        role: "WIFE OF THE PASTOR IN CHARGE",
        photo_url: "/assets/pastors/pastor-abimbola-akintolu.jpg"
    },
    {
        name: "Pastor Godswill Ihrieoma",
        role: "ASSISTANT PASTOR",
        photo_url: "/assets/pastors/pastor-godswill-ihrieoma.jpg"
    },
    {
        name: "Dcns. Anna Godswill",
        role: "WIFE OF THE ASSISTANT PASTOR",
        photo_url: "/assets/pastors/dcns-anna-godswill.jpg"
    }
].map(function (row, index) {
    return { ...row, bio: "", sort_order: index + 1, status: "published" };
});

function report(label, existing, inserted) {
    if (inserted) {
        console.log("  + " + label + ": " + existing + " rows added");
    } else {
        console.log("  = " + label + ": already has " + existing + " rows, skipped");
    }
}

async function seedTable(label, table, rows) {
    const existing = await db.select(table, {});

    if (existing.length) {
        report(label, existing.length, false);
        return;
    }

    await db.insert(table, rows);
    report(label, rows.length, true);
}

async function main() {
    console.log("Seeding Praise Tabernacle content");
    console.log("Database: " + (db.isConfigured() ? "Supabase" : "local development store (.dev/cms-db.json)"));
    console.log("");

    const settingsRows = await db.select("site_settings", {});
    const savedSettings = settingsRows[0];

    // schema.sql creates an empty row so the dashboard always has a form.
    // Fill it from the verified register when it has not been configured yet.
    if (savedSettings && savedSettings.address_line1) {
        console.log("  = Church information: already saved, skipped");
    } else if (savedSettings) {
        await db.update("site_settings", SETTINGS, [["id", "eq", 1]]);
        console.log("  + Church information: saved");
    } else {
        await db.insert("site_settings", SETTINGS);
        console.log("  + Church information: saved");
    }

    await seedTable("Pastors", "pastors", PASTORS);
    await seedTable("Services", "services", SERVICES);
    await seedTable("Carousel slides", "carousel_slides", SLIDES);
    await seedTable("Events", "events", EVENTS);
    await seedTable("Sermons", "media", MEDIA);
    await seedTable("Giving accounts", "giving_accounts", GIVING);
    await seedTable("House fellowships", "house_fellowships", FELLOWSHIPS);

    const categories = await db.select("faq_categories", {});

    if (categories.length) {
        console.log("  = FAQ categories: already has " + categories.length + " rows, skipped");
    } else {
        await db.insert(
            "faq_categories",
            FAQ_CATEGORIES.map(function (name, index) {
                return { name, sort_order: index + 1, status: "published" };
            })
        );
        console.log("  + FAQ categories: " + FAQ_CATEGORIES.length + " rows added");
    }

    const savedCategories = await db.select("faq_categories", {});
    const categoryIds = {};
    savedCategories.forEach(function (category) {
        categoryIds[category.name] = category.id;
    });

    await seedTable(
        "FAQs",
        "faqs",
        FAQS.map(function (faq, index) {
            return {
                question: faq.question,
                answer: faq.answer,
                category_id: categoryIds[faq.category] || null,
                sort_order: index + 1,
                status: "published"
            };
        })
    );

    await db.nextVersion();

    console.log("");
    console.log("Done. Open the dashboard and sign in to review the content.");
}

main().catch(function (error) {
    console.error("Seeding failed:", error.message);

    if (error.statusCode === 503) {
        console.error("Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to .env, or run this locally without them to use the development store.");
    }

    process.exitCode = 1;
});
