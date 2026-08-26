// Collect the translation keys that client components on the public/lightweight
// routes (auth, invite, maintenance, remote-desktop clients, shared links) can
// reference, by walking their import graphs. The root layout ships only these
// messages to the client; the authenticated dashboard segments provide the full
// catalog through their own layouts.
//
// Runs as part of `npm run build`; the generated file
// (src/app/publicClientMessageKeys.json) is committed so dev servers work
// without a prior build. Re-run manually after adding translation keys to any
// of the seeded routes: node generatePublicClientMessageKeys.mjs
import {
    readFileSync,
    readdirSync,
    statSync,
    existsSync,
    writeFileSync
} from "node:fs";
import path from "node:path";

const SRC = path.resolve("src");
const OUTPUT = path.join(SRC, "app", "publicClientMessageKeys.json");

// Route segments whose client components must work with the slim root-level
// message set. The heavy authenticated segments (admin, [orgId], setup) are
// intentionally absent: their layouts provide the full catalog.
const SEED_DIRS = [
    "app/auth",
    "app/invite",
    "app/maintenance-screen",
    "app/private-maintenance-screen",
    "app/rdp",
    "app/s",
    "app/ssh",
    "app/vnc"
];
const SEED_FILES = ["app/layout", "app/page", "app/not-found", "app/navigation"];

// Keys referenced with a dynamic argument somewhere in the seeded graph, which
// the literal scan below cannot see.
const DYNAMIC_KEYS = ["light", "dark", "system"];

const seen = new Set();
const queue = [];

function addFile(p) {
    if (!p) return;
    for (const cand of [
        p,
        p + ".tsx",
        p + ".ts",
        path.join(p, "index.tsx"),
        path.join(p, "index.ts")
    ]) {
        if (existsSync(cand) && statSync(cand).isFile()) {
            if (!seen.has(cand)) {
                seen.add(cand);
                queue.push(cand);
            }
            return;
        }
    }
}

function walkDir(dir) {
    if (!existsSync(dir)) return;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) walkDir(full);
        else if (/\.(tsx|ts)$/.test(e.name)) addFile(full);
    }
}

for (const dir of SEED_DIRS) walkDir(path.join(SRC, dir));
for (const file of SEED_FILES) addFile(path.join(SRC, file));

const importRe = /from\s+["']([^"']+)["']|import\(["']([^"']+)["']\)/g;
while (queue.length) {
    const file = queue.pop();
    let text;
    try {
        text = readFileSync(file, "utf8");
    } catch {
        continue;
    }
    let m;
    while ((m = importRe.exec(text))) {
        const spec = m[1] || m[2];
        if (!spec) continue;
        if (spec.startsWith("@app/")) addFile(path.join(SRC, spec.slice(5)));
        else if (spec.startsWith("."))
            addFile(path.resolve(path.dirname(file), spec));
    }
}

const keyRe = /\bt(?:\.rich|\.markup|\.raw|\.has)?\(\s*(["'])([A-Za-z0-9_.-]+)\1/g;
const keys = new Set(DYNAMIC_KEYS);
for (const file of seen) {
    const text = readFileSync(file, "utf8");
    let m;
    while ((m = keyRe.exec(text))) keys.add(m[2]);
}

const catalog = JSON.parse(
    readFileSync(path.resolve("messages", "en-US.json"), "utf8")
);
const list = [...keys].filter((k) => k in catalog).sort();
writeFileSync(OUTPUT, JSON.stringify(list, null, 2) + "\n");
console.log(
    `publicClientMessageKeys: walked ${seen.size} files, wrote ${list.length} keys`
);
