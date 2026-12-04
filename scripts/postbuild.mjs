/**
 * Runs after `next build` (static export to ./out):
 *
 * 1. Content-Security-Policy. GitHub Pages cannot send response headers, so the CSP
 *    is a <meta http-equiv> tag. Next.js App Router pages contain small inline
 *    <script> tags (the RSC payload). Rather than allowing 'unsafe-inline', this
 *    script hashes every inline script in each page and adds those exact SHA-256
 *    hashes to that page's policy: script-src stays 'self' plus known hashes.
 * 2. Fails the build if any HTML contains inline event handlers or javascript: URLs
 *    (they would be blocked by the CSP).
 * 3. Publishes the validated data as /data/offers.json and /data/merchants.json
 *    (served network-first by the service worker; handy for integrations).
 */
import { createHash } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const outDir = join(root, "out");

const BASE_POLICY = {
  "default-src": ["'self'"],
  // Offer pictures are shown from the publishers' own sites (https only).
  "img-src": ["'self'", "data:", "https:"],
  "style-src": ["'self'", "'unsafe-inline'"],
  "script-src": ["'self'"],
  "connect-src": ["'self'"],
  "base-uri": ["'self'"],
  "form-action": ["'none'"],
  "object-src": ["'none'"],
};

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else yield path;
  }
}

const INLINE_SCRIPT = /<script\b(?![^>]*\bsrc\s*=)([^>]*)>([\s\S]*?)<\/script>/gi;
const NON_JS_TYPE = /\btype\s*=\s*["']?(?!text\/javascript|module|["'])[^"'\s>]+/i;

function buildPolicy(hashes) {
  const policy = structuredClone(BASE_POLICY);
  policy["script-src"].push(...[...hashes].map((h) => `'sha256-${h}'`));
  return Object.entries(policy)
    .map(([directive, values]) => `${directive} ${values.join(" ")}`)
    .join("; ");
}

const problems = [];
let pages = 0;
let hashedScripts = 0;

for await (const file of walk(outDir)) {
  if (!file.endsWith(".html")) continue;
  const rel = relative(outDir, file);
  let html = await readFile(file, "utf8");

  if (html.includes('http-equiv="Content-Security-Policy"')) continue; // already has its own (offline.html)

  const hashes = new Set();
  for (const match of html.matchAll(INLINE_SCRIPT)) {
    const [, attrs, body] = match;
    if (NON_JS_TYPE.test(attrs ?? "")) continue; // JSON data blocks are not executed
    if (!body) continue;
    hashes.add(createHash("sha256").update(body, "utf8").digest("base64"));
  }
  hashedScripts += hashes.size;

  if (/\son[a-z]+\s*=\s*["']/i.test(html.replace(INLINE_SCRIPT, ""))) problems.push(`${rel}: inline event handler attribute found`);
  if (/(?:href|src)\s*=\s*["']\s*javascript:/i.test(html)) problems.push(`${rel}: javascript: URL found`);

  const meta = `<meta http-equiv="Content-Security-Policy" content="${buildPolicy(hashes)}"/>`;
  const charset = /<meta charSet="utf-8"\s*\/?>/i;
  if (charset.test(html)) html = html.replace(charset, (m) => `${m}${meta}`);
  else if (html.includes("<head>")) html = html.replace("<head>", `<head>${meta}`);
  else {
    problems.push(`${rel}: no <head> to insert the CSP into`);
    continue;
  }
  await writeFile(file, html);
  pages++;
}

if (problems.length) {
  console.error(`postbuild: ${problems.length} problem(s):\n  - ${problems.join("\n  - ")}`);
  process.exit(1);
}

await mkdir(join(outDir, "data"), { recursive: true });
await copyFile(join(root, "src/data/offers.json"), join(outDir, "data/offers.json"));
await copyFile(join(root, "src/data/merchants.json"), join(outDir, "data/merchants.json"));

console.log(`postbuild: CSP added to ${pages} pages (${hashedScripts} inline script hashes); data copied to out/data/.`);
