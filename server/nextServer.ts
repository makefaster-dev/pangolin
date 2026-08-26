import next from "next";
import express from "express";
import { parse } from "url";
import fs from "fs";
import path from "path";
import logger from "@server/logger";
import config from "@server/lib/config";
import { SESSION_COOKIE_NAME } from "@server/auth/sessions/app";
import { stripDuplicateSesions } from "./middlewares/stripDuplicateSessions";

const nextPort = config.getRawConfig().server.next_port;

const staticAssetsDir = path.join(process.cwd(), ".next", "static");

const CONTENT_TYPES: Record<string, string> = {
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".json": "application/json; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
    ".map": "application/json; charset=utf-8"
};

// Give anonymous HTML documents a short freshness window so repeat visits
// skip the full document round trip. Only applies when no session cookie is
// present: the moment a user signs in, their requests carry the cookie and
// keep the framework's no-store behavior.
function shortHtmlFreshness(
    req: express.Request,
    res: express.Response,
    nextFn: express.NextFunction
) {
    if (req.method !== "GET") return nextFn();
    const cookieHeader = req.headers.cookie;
    if (
        typeof cookieHeader === "string" &&
        cookieHeader.includes(`${SESSION_COOKIE_NAME}=`)
    ) {
        return nextFn();
    }
    const originalWriteHead = res.writeHead.bind(res);
    res.writeHead = ((...args: any[]) => {
        const contentType = String(res.getHeader("content-type") ?? "");
        if (res.statusCode === 200 && contentType.includes("text/html")) {
            res.setHeader(
                "Cache-Control",
                "private, max-age=60, must-revalidate"
            );
        }
        return (originalWriteHead as any)(...args);
    }) as typeof res.writeHead;
    nextFn();
}

// Serve pre-generated brotli siblings (see precompress.mjs) for immutable
// static assets so clients that accept br skip the larger gzip stream.
function serveBrotliSibling(
    req: express.Request,
    res: express.Response,
    nextFn: express.NextFunction
) {
    if (req.method !== "GET" && req.method !== "HEAD") return nextFn();
    if (!req.path.startsWith("/_next/static/")) return nextFn();
    const acceptEncoding = req.headers["accept-encoding"];
    if (typeof acceptEncoding !== "string" || !/\bbr\b/.test(acceptEncoding)) {
        return nextFn();
    }
    const ext = path.extname(req.path);
    const contentType = CONTENT_TYPES[ext];
    if (!contentType) return nextFn();
    const relative = req.path.slice("/_next/static/".length);
    const resolved = path.normalize(path.join(staticAssetsDir, relative));
    if (!resolved.startsWith(staticAssetsDir + path.sep)) return nextFn();
    const brotliPath = `${resolved}.br`;
    fs.stat(brotliPath, (err, stat) => {
        if (err || !stat.isFile()) return nextFn();
        res.setHeader("Content-Type", contentType);
        res.setHeader("Content-Encoding", "br");
        res.setHeader("Content-Length", stat.size);
        res.setHeader("Vary", "Accept-Encoding");
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        if (req.method === "HEAD") return res.end();
        fs.createReadStream(brotliPath)
            .on("error", () => {
                if (!res.headersSent) nextFn();
            })
            .pipe(res);
    });
}

export async function createNextServer() {
    //   const app = next({ dev });
    const app = next({
        dev: process.env.ENVIRONMENT !== "prod",
        turbopack: false
    });
    const handle = app.getRequestHandler();

    await app.prepare();

    const nextServer = express();

    nextServer.use(serveBrotliSibling);
    nextServer.use(shortHtmlFreshness);
    nextServer.use(stripDuplicateSesions);

    nextServer.all("/{*splat}", (req, res) => {
        const parsedUrl = parse(req.url!, true);
        return handle(req, res, parsedUrl);
    });

    nextServer.listen(nextPort, (err?: any) => {
        if (err) throw err;
        logger.info(
            `Dashboard Web UI server is running on http://localhost:${nextPort}`
        );
    });

    return nextServer;
}
