import type { PageLink } from "./html";

/**
 * Finds a merchant's or bank's promotions pages from its homepage by looking at
 * same-site links whose URL or text mentions offers, promotions, deals, etc.
 * No URLs are guessed: only links the site itself publishes are followed.
 */

const POSITIVE: [RegExp, number][] = [
  [/card[-_ ]?(offers?|promotions?|privileges?|deals?)/i, 6],
  [/promotions?|promos?\b/i, 5],
  [/\boffers?\b/i, 5],
  [/\bdeals?\b|discounts?|\bsale\b|savings?/i, 4],
  [/privileges?|rewards?|cashback|instal+ments?|\bemi\b/i, 2],
];

const NEGATIVE = /login|log-in|sign[-_ ]?(in|up)|register|account|cart|checkout|basket|wishlist|careers?|jobs|vacanc|investor|annual[-_ ]report|privacy|cookie|terms|faq|contact|expired|past[-_ ]?(?:promotions|offers|deals)/i;
/** Product catalogues and unfilled page templates ({{…}}) are never offer pages. */
const NOT_OFFER_PAGE = /\/(?:products?|product-?details|productdetails|items?|category|categories|cart|search)(?:\/|$)|\{\{|\}\}|%7B%7B/i;
/** Banking product pages (accounts, deposits, loans…) aren't card or shop promotions. */
const BANKING_PRODUCT = /(?:^|[/_-])(?:accounts?|deposits?|loans?|savings?|saver|leasing|insurance|pawning|remittances?|business-banking|corporate-banking|clubs-and-societies|treasury|rates?-and)(?:[/_-]|$)/i;
const NON_PAGE_FILE = /\.(?:pdf|jpe?g|png|gif|webp|zip|docx?|xlsx?)$/i;

function siteKey(hostname: string): string {
  return hostname.replace(/^www\./, "").toLowerCase();
}

export function isSameSite(url: string, homepage: string): boolean {
  try {
    const a = siteKey(new URL(url).hostname);
    const b = siteKey(new URL(homepage).hostname);
    return a === b || a.endsWith(`.${b}`);
  } catch {
    return false;
  }
}

export function scoreLink(link: PageLink): number {
  const pathname = new URL(link.url).pathname;
  if (NON_PAGE_FILE.test(pathname) || NOT_OFFER_PAGE.test(pathname) || BANKING_PRODUCT.test(pathname)) return 0;
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    // keep the raw path
  }
  const haystack = `${decoded} ${link.text}`;
  if (NEGATIVE.test(haystack)) return 0;
  let score = 0;
  for (const [pattern, weight] of POSITIVE) if (pattern.test(haystack)) score += weight;
  return score;
}

export function discoverPromoPages(links: PageLink[], homepage: string, max: number): string[] {
  const best = new Map<string, number>();
  for (const link of links) {
    if (!isSameSite(link.url, homepage)) continue;
    const url = new URL(link.url);
    url.search = "";
    const key = url.href.replace(/\/$/, "");
    if (key === homepage.replace(/\/$/, "")) continue;
    const score = scoreLink(link);
    if (score > 0) best.set(key, Math.max(best.get(key) ?? 0, score));
  }
  return [...best.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].length - b[0].length || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([url]) => url);
}

/**
 * Links from an offer listing page to individual offer pages (one offer per page),
 * e.g. /promotion/hotel-x-20-off/ or /card-offers/abc. Many banks list offers as
 * cards that link to a detail page, so the details are only on that page.
 */
const DETAIL_HINT = /promo|promotion|offer|deal|discount|privilege|cashback|instal|sale|campaign/i;
const LISTING_ONLY = /(?:^|\/)(?:category|categories|promotion-category|tag|tags|page|archive|search|filter)(?:\/|$)/i;

export function discoverOfferDetailLinks(links: PageLink[], listingUrl: string, max: number): string[] {
  const listing = new URL(listingUrl);
  const listingPath = listing.pathname.replace(/\/+$/, "");
  const found: string[] = [];
  const seen = new Set<string>();
  for (const link of links) {
    if (!isSameSite(link.url, listingUrl)) continue;
    let url: URL;
    try {
      url = new URL(link.url);
    } catch {
      continue;
    }
    url.hash = "";
    const path = url.pathname.replace(/\/+$/, "");
    if (!path || path === listingPath || path === "") continue;
    if (NON_PAGE_FILE.test(path) || NOT_OFFER_PAGE.test(path) || LISTING_ONLY.test(path) || NEGATIVE.test(path) || BANKING_PRODUCT.test(path)) continue;
    const segments = path.split("/").filter(Boolean);
    const last = segments.at(-1) ?? "";
    // An offer detail page usually has a descriptive slug (several words) under an offer-ish path,
    // or is listed under the listing page's own path.
    const underListing = listingPath.length > 1 && path.startsWith(`${listingPath}/`);
    const offerish = DETAIL_HINT.test(path) || DETAIL_HINT.test(link.text);
    const descriptiveSlug = /[a-z0-9]+[-_][a-z0-9]+/i.test(last) || /^\d+$/.test(last);
    if (!(underListing || (offerish && descriptiveSlug && segments.length >= 2))) continue;
    const key = `${url.origin}${path}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push(`${url.origin}${path}${url.search}`);
    if (found.length >= max) break;
  }
  return found;
}

/** Sitemap URLs a site declares in its robots.txt ("Sitemap: https://…"). */
export function parseSitemapDirectives(robotsTxt: string): string[] {
  return [...robotsTxt.matchAll(/^\s*sitemap:\s*(\S+)/gim)].map((m) => m[1]!).filter((u) => /^https:\/\//i.test(u));
}

/** <loc> entries of a sitemap or sitemap index, and whether it is an index. */
export function parseSitemap(xml: string): { index: boolean; urls: string[] } {
  const index = /<sitemapindex\b/i.test(xml);
  const urls = [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)\s*(?:\]\]>)?\s*<\/loc>/gi)].map((m) => m[1]!.replace(/&amp;/g, "&"));
  return { index, urls };
}

/** Child sitemaps worth opening from an index (pages and promotions before products and blog posts). */
export function pickChildSitemaps(urls: string[], max: number): string[] {
  const score = (u: string) => (/promo|offer|deal|discount|card/i.test(u) ? 3 : /page/i.test(u) ? 2 : /product|post|blog|news|author|tag|categor|image|video/i.test(u) ? 0 : 1);
  return [...urls].sort((a, b) => score(b) - score(a)).filter((u) => score(u) > 0).slice(0, max);
}

/** Offer/promotion pages among a sitemap's URLs (same rules as homepage links, using the URL only). */
export function promoPagesFromSitemap(urls: string[], homepage: string, max: number): string[] {
  return discoverPromoPages(
    urls.map((url) => ({ url, text: "" })),
    homepage,
    max,
  );
}
