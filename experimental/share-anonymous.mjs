#!/usr/bin/env node
// Generate a MakeCode share link for a project folder.
// Mirrors src/web/shareLink.ts but runs standalone from the command line.
//
// Usage:
//   node share.mjs [projectDir] [--target arcade] [--target-version 1.13.27]
//
// Defaults: projectDir = cwd, target = "arcade".
// Target versions are resolved the same way makecode-core does it:
// scrape pxtConfig from https://<target>.makecode.com/, then GET
// <pxtCdnUrl>target.json. Skipped if --target-version is provided.

import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { randomUUID, randomBytes } from "node:crypto";

const API_ROOT = "https://www.makecode.com";

function parseArgs(argv) {
    const args = { projectDir: process.cwd(), target: "arcade", targetVersion: null };
    const positional = [];
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === "--target") args.target = argv[++i];
        else if (a === "--target-version") args.targetVersion = argv[++i];
        else if (a === "-h" || a === "--help") {
            console.log("Usage: node share.mjs [projectDir] [--target arcade] [--target-version x.y.z]");
            process.exit(0);
        } else if (a.startsWith("--")) {
            throw new Error(`Unknown flag: ${a}`);
        } else {
            positional.push(a);
        }
    }
    if (positional[0]) args.projectDir = resolve(positional[0]);
    return args;
}

// Parse the `var pxtConfig = { ... };` block out of the editor's index.html.
// Same brace-counting approach makecode-core/downloader.js uses.
function extractPxtConfig(html) {
    let raw = "";
    let open = 0;
    for (const line of html.split("\n")) {
        if (line.indexOf("var pxtConfig =") !== -1) {
            open++;
            raw += line.slice(line.indexOf("{"));
        } else if (open) {
            if (line.indexOf("{") !== -1) open++;
            if (line.indexOf("}") !== -1) {
                open--;
                if (open === 0) {
                    raw += line.slice(0, line.indexOf("}") + 1);
                    break;
                }
            }
            raw += line;
        }
    }
    if (!raw) throw new Error("pxtConfig block not found in editor HTML");
    return JSON.parse(raw);
}

async function fetchTargetVersions(target) {
    const editorUrl = `https://${target}.makecode.com/`;
    const htmlRes = await fetch(editorUrl);
    if (!htmlRes.ok) throw new Error(`GET ${editorUrl} -> ${htmlRes.status}`);
    const cfg = extractPxtConfig(await htmlRes.text());
    if (!cfg.pxtCdnUrl) throw new Error("pxtConfig.pxtCdnUrl missing");

    const targetJsonUrl = `${cfg.pxtCdnUrl}target.json`;
    const tjRes = await fetch(targetJsonUrl);
    if (!tjRes.ok) throw new Error(`GET ${targetJsonUrl} -> ${tjRes.status}`);
    const json = await tjRes.json();
    if (!json.versions || !json.versions.target) {
        throw new Error(`target.json from ${targetJsonUrl} has no .versions.target`);
    }
    return json.versions;
}

function guid() {
    if (typeof randomUUID === "function") return randomUUID();
    const b = randomBytes(16);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = b.toString("hex");
    return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;
}

async function buildRequest(projectDir, target, versions) {
    const configRaw = await readFile(join(projectDir, "pxt.json"), "utf8");
    const config = JSON.parse(configRaw);

    const files = { "pxt.json": configRaw };
    for (const f of config.files || []) {
        files[f] = await readFile(join(projectDir, f), "utf8");
    }
    for (const f of config.testFiles || []) {
        files[f] = await readFile(join(projectDir, f), "utf8");
    }

    const now = Date.now();
    const header = {
        name: config.name,
        meta: { versions },
        editor: "tsprj",
        pubId: undefined,
        pubCurrent: false,
        target,
        targetVersion: versions.target,
        id: guid(),
        recentUse: now,
        modificationTime: now,
        path: config.name,
        saveId: {},
        githubCurrent: false,
        pubVersions: [],
    };

    return {
        id: header.id,
        name: config.name,
        target,
        targetVersion: versions.target,
        description: config.description || "Made with ❤️ in MakeCode for Visual Studio Code .",
        editor: "tsprj",
        header: JSON.stringify(header),
        text: JSON.stringify(files),
        meta: { versions },
    };
}

async function main() {
    const { projectDir, target, targetVersion } = parseArgs(process.argv.slice(2));

    const versions = targetVersion
        ? { target: targetVersion }
        : await fetchTargetVersions(target);

    const body = await buildRequest(projectDir, target, versions);

    const res = await fetch(`${API_ROOT}/api/scripts`, {
        method: "POST",
        headers: { "content-type": "application/json; charset=utf8" },
        body: JSON.stringify(body),
    });

    const text = await res.text();
    if (!res.ok) {
        console.error(`POST /api/scripts -> ${res.status}`);
        console.error(text);
        process.exit(1);
    }

    const { shortid } = JSON.parse(text);
    console.log(`${API_ROOT}/${shortid}`);
}

main().catch(err => {
    console.error(err.message || err);
    process.exit(1);
});
