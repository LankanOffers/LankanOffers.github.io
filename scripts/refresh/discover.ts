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

const NEGATIVE = /login|log-in|sign[-_ ]?(in|up)|register|account|cart|checkout|basket|wishlist|careers?|jobs|vacanc|investor|annual[-_ ]report|privacy|cookie|terms|faq|contact/i;
/** Product catalogues and unfilled page templates ({{…}}) are never offer pages. */
const NOT_OFFER_PAGE = /\/(?:products?|product-?details|productdetails|items?|category|categories|cart|search)(?:\/|$)|\{\{|\}\}|%7B%7B/i;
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
  if (NON_PAGE_FILE.test(pathname) || NOT_OFFER_PAGE.test(pathname)) return 0;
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
