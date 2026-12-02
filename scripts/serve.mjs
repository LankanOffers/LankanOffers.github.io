/**
 * Serves ./out the way GitHub Pages does, optionally under a sub-path.
 *
 *   npm start                                    → http://localhost:3000/
 *   NEXT_PUBLIC_BASE_PATH=/lanka-offers npm run build && \
 *   NEXT_PUBLIC_BASE_PATH=/lanka-offers npm start → http://localhost:3000/lanka-offers/
 *
 * Use the same NEXT_PUBLIC_BASE_PATH for build and start. PORT overrides the port.
 */
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { createGzip } from "node:zlib";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const outDir = fileURLToPath(new URL("../out", import.meta.url));
const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? "").replace(/\/+$/, "");
const port = Number(process.env.PORT ?? 3000);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

async function fileAt(path) {
  try {
    const s = await stat(path);
    return s.isFile() ? path : null;
  } catch {
    return null;
  }
}

const COMPRESSIBLE = new Set([".html", ".js", ".css", ".json", ".txt", ".webmanifest", ".svg"]);

// Like GitHub Pages: gzip text responses and allow short-lived caching.
function send(req, res, status, file) {
  const ext = extname(file);
  const headers = { "Content-Type": TYPES[ext] ?? "application/octet-stream", "Cache-Control": "max-age=600" };
  if (COMPRESSIBLE.has(ext) && /\bgzip\b/.test(req.headers["accept-encoding"] ?? "")) {
    res.writeHead(status, { ...headers, "Content-Encoding": "gzip", Vary: "Accept-Encoding" });
    createReadStream(file).pipe(createGzip()).pipe(res);
  } else {
    res.writeHead(status, headers);
    createReadStream(file).pipe(res);
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    pathname = "/";
  }

  const notFound = async () => {
    const page = await fileAt(join(outDir, "404.html"));
    if (page) send(req, res, 404, page);
    else res.writeHead(404).end("Not found");
  };

  if (basePath && pathname === basePath) {
    res.writeHead(301, { Location: `${basePath}/${url.search}` }).end();
    return;
  }
  if (basePath && !pathname.startsWith(`${basePath}/`)) return notFound();

  const local = normalize(join(outDir, pathname.slice(basePath.length)));
  if (local !== outDir && !local.startsWith(outDir + sep)) return notFound();

  const direct = pathname.endsWith("/") ? await fileAt(join(local, "index.html")) : await fileAt(local);
  if (direct) return send(req, res, 200, direct);

  // GitHub Pages redirects /dir to /dir/ when dir/index.html exists.
  if (!pathname.endsWith("/") && (await fileAt(join(local, "index.html")))) {
    res.writeHead(301, { Location: `${pathname}/${url.search}` }).end();
    return;
  }
  const html = await fileAt(`${local}.html`);
  if (html) return send(req, res, 200, html);
  return notFound();
}).listen(port, () => {
  console.log(`Serving ./out at http://localhost:${port}${basePath}/`);
});
