// Pre-generate brotli siblings for built static assets so the server can send
// the densest encoding without paying runtime compression cost.
import { promises as fs } from "node:fs";
import path from "node:path";
import { brotliCompress, constants } from "node:zlib";
import { promisify } from "node:util";

const brotli = promisify(brotliCompress);

const STATIC_DIR = path.join(process.cwd(), ".next", "static");
const EXTENSIONS = new Set([".js", ".css", ".svg", ".json", ".txt", ".map"]);
const MIN_BYTES = 1024;

async function* walk(dir) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            yield* walk(full);
        } else {
            yield full;
        }
    }
}

let files = 0;
let before = 0;
let after = 0;

try {
    await fs.access(STATIC_DIR);
} catch {
    console.error(`precompress: ${STATIC_DIR} does not exist; run next build first`);
    process.exit(1);
}

const jobs = [];
for await (const file of walk(STATIC_DIR)) {
    if (!EXTENSIONS.has(path.extname(file))) continue;
    jobs.push(
        (async () => {
            const source = await fs.readFile(file);
            if (source.length < MIN_BYTES) return;
            const compressed = await brotli(source, {
                params: {
                    [constants.BROTLI_PARAM_QUALITY]: 11,
                    [constants.BROTLI_PARAM_SIZE_HINT]: source.length
                }
            });
            if (compressed.length >= source.length) return;
            await fs.writeFile(`${file}.br`, compressed);
            files += 1;
            before += source.length;
            after += compressed.length;
        })()
    );
}
await Promise.all(jobs);
console.log(
    `precompress: wrote ${files} brotli siblings (${before} -> ${after} bytes)`
);
