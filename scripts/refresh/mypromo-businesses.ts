/**
 * One-off discovery helper: lists the businesses and banks that currently have promotions on
 * mypromo.lk, with the official website each one's profile links to. Nothing from mypromo.lk is
 * imported: the official websites are added as sources by hand after review, and offers are only
 * ever read from them. Usage: npx tsx scripts/refresh/mypromo-businesses.ts > businesses.json
 */
import { politeFetch } from "./http";
import { decodeEntities, extractLinks, htmlToText } from "./html";

const SITE = "https://www.mypromo.lk";
const RECENT_DAYS = Number(process.env.MYPROMO_RECENT_DAYS ?? 120);

const sitemap = (await politeFetch(`${SITE}/sitemap/promotions`, "application/xml,text/xml")).body;
const cutoff = new Date(Date.now() - RECENT_DAYS * 86_400_000).toISOString().slice(0, 10);
const slugs = new Map<string, number>();
for (const m of sitemap.matchAll(/<url>\s*<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)) {
  if (m[2]! < cutoff) continue;
  const slug = new URL(m[1]!).pathname.split("/")[1];
  if (slug) slugs.set(slug, (slugs.get(slug) ?? 0) + 1);
}
console.error(`${slugs.size} businesses with promotions since ${cutoff}`);

const out: { slug: string; name: string; category: string; current: number; website: string | null }[] = [];
for (const [slug] of [...slugs].sort((a, b) => b[1] - a[1])) {
  try {
    const page = await politeFetch(`${SITE}/${slug}`);
    const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(page.body);
    const name = h1 ? decodeEntities(htmlToText(h1[1]!)).trim() : slug;
    const text = htmlToText(page.body);
    const current = Number(/(\d+)\s+Current promotions?/i.exec(text)?.[1] ?? 0);
    const after = text.split("\n").map((l) => l.trim());
    const category = after[after.findIndex((l) => l === `## ${name}`) + 1] ?? "";
    const site = extractLinks(page.body, page.url).find((l) => l.text.trim() === "Website" && !/mypromo\.lk/.test(new URL(l.url).host));
    let website: string | null = null;
    if (site) {
      const url = new URL(site.url);
      for (const key of [...url.searchParams.keys()]) if (key.startsWith("utm_")) url.searchParams.delete(key);
      website = url.href;
    }
    out.push({ slug, name, category, current, website });
    console.error(`${slug}: ${name} | ${category} | ${current} current | ${website ?? "-"}`);
  } catch (error) {
    console.error(`${slug}: failed ${(error as Error).message}`);
  }
}
console.log(`<<<FILE mypromo-businesses.json\n${JSON.stringify(out.filter((b) => b.current > 0), null, 1)}\n>>>FILE`);
