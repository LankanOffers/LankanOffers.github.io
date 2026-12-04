/**
 * Looks at a site before it is added as a source: prints its robots.txt, and for each URL
 * (rendered in the headless browser) the visible text, the links and the pictures.
 * Usage: npx tsx scripts/refresh/probe.ts https://site/ [https://site/page …]
 * Same politeness as the refresh: robots.txt respected, 2 s between pages, clear User-Agent.
 */
import { createRenderer } from "./render";
import { extractLinks, htmlToText } from "./html";
import { USER_AGENT } from "./http";
import { pageWithImages } from "./images";

const urls = process.argv.slice(2);
const origins = [...new Set(urls.map((u) => new URL(u).origin))];
for (const origin of origins) {
  try {
    const res = await fetch(`${origin}/robots.txt`, { headers: { "User-Agent": USER_AGENT } });
    console.log(`=== ${origin}/robots.txt → ${res.status}\n${(await res.text()).slice(0, 3000)}`);
  } catch (error) {
    console.log(`=== ${origin}/robots.txt failed: ${(error as Error).message}`);
  }
}
const renderer = await createRenderer(console.log);
for (const url of urls) {
  // Plain fetch first: shows whether the page needs JavaScript at all, and prints sitemaps raw.
  try {
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
    const body = await res.text();
    const locs = [...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    console.log(`\n=== FETCH ${url} → ${res.status} ${res.headers.get("content-type")} (${body.length} bytes, text ${htmlToText(body).length} chars, ${locs.length} <loc>)`);
    if (locs.length > 0 || /xml/.test(res.headers.get("content-type") ?? "")) {
      console.log(body.slice(0, 4000));
      continue;
    }
  } catch (error) {
    console.log(`\n=== FETCH ${url} failed: ${(error as Error).message}`);
  }
  await new Promise((r) => setTimeout(r, 2000));
  try {
    const page = renderer ? await renderer.render(url) : null;
    if (!page) throw new Error("no headless browser");
    console.log(`\n=== PAGE ${url} → ${page.url} (${page.body.length} bytes of HTML)`);
    console.log(`--- TEXT\n${htmlToText(page.body).slice(0, 25_000)}`);
    const links = extractLinks(page.body, page.url);
    console.log(`--- LINKS (${links.length})`);
    for (const l of [...new Map(links.map((l) => [l.url, l])).values()].slice(0, 400)) console.log(`${l.url} | ${l.text}`);
    const images = pageWithImages(page.body, page.url).entries.filter((e) => e.image);
    console.log(`--- IMAGES (${images.length})`);
    for (const e of images.slice(0, 60)) console.log(e.image);
    console.log(`--- HTML SAMPLE\n${page.body.replace(/\s+/g, " ").slice(0, 6000)}`);
  } catch (error) {
    console.log(`\n=== PAGE ${url} failed: ${(error as Error).message}`);
  }
}
await renderer?.close();
