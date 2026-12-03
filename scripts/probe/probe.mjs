/**
 * Developer tool (run by .github/workflows/probe.yml): fetches each URL in urls.txt
 * and prints what is needed to read a page built with JavaScript: size, title,
 * script sources, embedded JSON (Next/Nuxt data), API-looking URLs and a text sample.
 */
import { readFile } from "node:fs/promises";

const UA = "LankaOffersBot/0.2 (+https://github.com/LankanOffers/LankanOffers.github.io)";
const urls = (await readFile(new URL("./urls.txt", import.meta.url), "utf8")).split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));

for (const url of urls) {
  console.log(`\n==================== ${url}`);
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/html,application/json,*/*" }, signal: AbortSignal.timeout(30000) });
    const body = await res.text();
    console.log(`status=${res.status} type=${res.headers.get("content-type")} final=${res.url} bytes=${body.length}`);
    if (!/html/i.test(res.headers.get("content-type") ?? "")) {
      console.log(body.slice(0, 3000));
      continue;
    }
    console.log("title:", /<title>([\s\S]*?)<\/title>/i.exec(body)?.[1]?.trim());
    const scripts = [...body.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)].map((m) => m[1]);
    console.log(`scripts (${scripts.length}):\n  ${scripts.slice(0, 40).join("\n  ")}`);
    const inline = [...body.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
    console.log(`inline scripts: ${inline.length}, sizes: ${inline.map((s) => s.length).join(",")}`);
    for (const s of inline.filter((s) => s.length > 200).slice(0, 8)) console.log("--- inline sample:", s.slice(0, 1500).replace(/\s+/g, " "));
    const api = new Set([...body.matchAll(/["'`]((?:https?:)?\/\/[^"'`\s]*?(?:api|json|graphql|offer|promo|wp-json|ajax)[^"'`\s]*)["'`]|["'`](\/[^"'`\s]*?(?:api|json|graphql|ajax|wp-json)[^"'`\s]*)["'`]/gi)].map((m) => m[1] ?? m[2]));
    console.log(`api-looking urls (${api.size}):\n  ${[...api].slice(0, 60).join("\n  ")}`);
    const tabs = [...new Set([...body.matchAll(/firstTab=([\w-]+)/g)].map((m) => m[1]))];
    console.log("firstTab values:", tabs.join(", "));
    const text = body.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    const i = text.search(/%\s*off|discount|offer/i);
    console.log("text sample around first offer word:", text.slice(Math.max(0, i - 300), i + 1500));
    // Also look inside the first-party JS bundles for API endpoints.
    for (const src of scripts.filter((s) => !/googletag|gtag|facebook|analytics|hotjar|jquery/i.test(s)).slice(0, 12)) {
      const jsUrl = new URL(src, res.url).href;
      try {
        const js = await (await fetch(jsUrl, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(30000) })).text();
        const found = new Set([...js.matchAll(/["'`]((?:https?:)?\/\/[^"'`\s]{4,200}|\/[^"'`\s]{2,200})["'`]/g)].map((m) => m[1]).filter((u) => /api|offer|promo|card|json|graphql|ajax/i.test(u)));
        if (found.size) console.log(`  js ${jsUrl} (${js.length} bytes):\n    ${[...found].slice(0, 40).join("\n    ")}`);
      } catch (error) {
        console.log(`  js ${jsUrl}: ${error.message}`);
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
  } catch (error) {
    console.log("error:", error.message);
  }
  await new Promise((r) => setTimeout(r, 2000));
}
