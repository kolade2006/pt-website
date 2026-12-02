"use strict";

/*
 * First administrator setup.
 *
 *   npm run admin:create
 *   npm run admin:create -- --email pastor@example.com --name "Church Office"
 *
 * There is no public registration screen. This script is the only way to
 * create the first owner account. Run it where the environment variables live
 * (your machine or a trusted shell with the service-role key).
 */

require("./_env")();

const readline = require("readline");
const db = require("../api/_lib/db");
const auth = require("../api/_lib/auth");
const { isEmail, cleanText } = require("../api/_lib/http");

function argValue(name) {
    const index = process.argv.indexOf("--" + name);

    if (index !== -1 && process.argv[index + 1]) {
        return process.argv[index + 1];
    }

    const inline = process.argv.find(function (argument) {
        return argument.startsWith("--" + name + "=");
    });

    return inline ? inline.split("=").slice(1).join("=") : "";
}

function ask(question, hidden) {
    return new Promise(function (resolve) {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });

        if (hidden) {
            rl._writeToOutput = function () {
                // Keep the password off the screen.
            };
        }

        rl.question(question, function (answer) {
            rl.close();

            if (hidden) {
                process.stdout.write("\n");
            }

            resolve(answer);
        });
    });
}

async function main() {
    console.log("Praise Tabernacle - administrator setup");
    console.log("Database: " + (db.isConfigured() ? "Supabase" : "local development store (.dev/cms-db.json)"));
    console.log("");

    const email = String(argValue("email") || (await ask("Email address: ")))
        .trim()
        .toLowerCase();

    if (!isEmail(email)) {
        throw new Error("That is not a valid email address.");
    }

    const name = cleanText(argValue("name") || (await ask("Full name: ")), 120);

    if (!name) {
        throw new Error("A name is required.");
    }

    let password = argValue("password");

    if (!password) {
        password = await ask("Password (hidden): ", true);

        const confirm = await ask("Repeat password: ", true);

        if (password !== confirm) {
            throw new Error("The two passwords do not match.");
        }
    }

    const problems = auth.passwordProblems(password);

    if (problems.length) {
        throw new Error(problems.join(" "));
    }

    const existing = await db.findOne("admin_users", [["email", "eq", email]]);
    const hashed = auth.hashPassword(password);

    if (existing) {
        await db.update(
            "admin_users",
            {
                name,
                password_hash: hashed.hash,
                password_salt: hashed.salt,
                must_change_password: false,
                is_active: true,
                failed_attempts: 0,
                locked_until: null
            },
            [["id", "eq", existing.id]]
        );

        console.log("");
        console.log("Updated the password for " + email + " (" + existing.role + ").");
    } else {
        const rows = await db.insert("admin_users", {
            name,
            email,
            role: "owner",
            password_hash: hashed.hash,
            password_salt: hashed.salt,
            must_change_password: false
        });

        console.log("");
        console.log("Created the owner account " + email + " (" + rows[0].id + ").");
    }

    const owners = await db.select("admin_users", { filters: [["role", "eq", "owner"]] });

    console.log("Active owners: " + owners.filter(function (row) { return row.is_active; }).length);
    console.log("");
    console.log("Sign in at /admin (or admin.your-domain once DNS is live).");
    console.log("Password requirements: 12+ characters, upper and lower case, a number and a symbol.");
}

main().catch(function (error) {
    console.error("");
    console.error("Setup failed: " + error.message);
    process.exitCode = 1;
});
