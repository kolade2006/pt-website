"use strict";

/* Loads .env into process.env for the command-line scripts. */

const fs = require("fs");
const path = require("path");

module.exports = function loadEnvFile() {
    const envPath = path.join(__dirname, "..", ".env");

    if (!fs.existsSync(envPath)) {
        return;
    }

    fs.readFileSync(envPath, "utf8")
        .split(/\r?\n/)
        .forEach(function (line) {
            const trimmed = line.trim();

            if (!trimmed || trimmed.startsWith("#")) {
                return;
            }

            const separator = trimmed.indexOf("=");

            if (separator === -1) {
                return;
            }

            const key = trimmed.slice(0, separator).trim();
            let value = trimmed.slice(separator + 1).trim();

            if (
                (value.startsWith('"') && value.endsWith('"')) ||
                (value.startsWith("'") && value.endsWith("'"))
            ) {
                value = value.slice(1, -1);
            }

            if (!(key in process.env)) {
                process.env[key] = value;
            }
        });
};
