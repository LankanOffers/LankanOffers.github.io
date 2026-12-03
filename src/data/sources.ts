import { z } from "zod";
import type { Merchant, OfferUrl, SourceStatus } from "./types";
import { DataValidationError, isHttpsUrl, isValidIsoDate } from "./validate";

/**
 * Validation for src/data/offer-urls.json (pages to read for offers) and
 * src/data/source-status.json (what happened on the last check). Used at build
 * time, by `npm run validate`, by the refresh pipeline and by `npm run url:add`.
 */

/** Canonical form used for comparisons: lower-case host, no fragment, no default port, no trailing slash. */
export function normalizeUrl(value: string): string {
  const url = new URL(value.trim());
  url.hash = "";
  url.hostname = url.hostname.toLowerCase();
  if ((url.protocol === "https:" && url.port === "443") || (url.protocol === "http:" && url.port === "80")) url.port = "";
  let href = url.href;
  if (url.pathname !== "/" && href.endsWith("/") && !url.search) href = href.slice(0, -1);
  if (url.pathname === "/" && !url.search) href = href.replace(/\/$/, "");
  return href;
}

function siteKey(hostname: string): string {
  return hostname.toLowerCase().replace(/^www\./, "");
}

/** Merchant whose website is on the same site (or a subdomain of it) as the URL, if exactly one matches. */
export function inferMerchantId(url: string, merchants: readonly Merchant[]): string | null {
  let host: string;
  try {
    host = siteKey(new URL(url).hostname);
  } catch {
    return null;
  }
  const matches = merchants.filter((m) => {
    const site = siteKey(new URL(m.website).hostname);
    return host === site || host.endsWith(`.${site}`);
  });
  return matches.length === 1 ? matches[0]!.id : null;
}

/** True when the URL is on the merchant's own website. */
export function isOfficialSite(url: string, merchant: Merchant): boolean {
  try {
    const host = siteKey(new URL(url).hostname);
    const site = siteKey(new URL(merchant.website).hostname);
    return host === site || host.endsWith(`.${site}`);
  } catch {
    return false;
  }
}

const entrySchema = z.strictObject({
  url: z.string().refine(isHttpsUrl, { message: "must be an https:// URL" }),
  merchantId: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
  label: z.string().trim().min(1).max(60).optional(),
  enabled: z.boolean().default(true),
  render: z.boolean().optional(),
  notes: z.string().trim().max(300).optional(),
});

const fileSchema = z.strictObject({
  $comment: z.string().optional(),
  urls: z.array(z.unknown()),
});

export function validateOfferUrls(raw: unknown, merchants: readonly Merchant[]): OfferUrl[] {
  const file = fileSchema.safeParse(raw);
  if (!file.success) throw new DataValidationError(['offer-urls.json: must be an object like { "urls": [ ... ] }']);
  const issues: string[] = [];
  const result: OfferUrl[] = [];
  const seen = new Map<string, number>();
  const byId = new Map(merchants.map((m) => [m.id, m]));

  file.data.urls.forEach((rawEntry, index) => {
    const label = `offer-urls[${index}]`;
    const parsed = entrySchema.safeParse(rawEntry);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) issues.push(`${label}${issue.path.length ? `.${issue.path.join(".")}` : ""}: ${issue.message}`);
      return;
    }
    const entry = parsed.data;
    const url = normalizeUrl(entry.url);
    const previous = seen.get(url);
    if (previous !== undefined) {
      issues.push(`${label}: ${url} is already listed at offer-urls[${previous}]`);
      return;
    }
    seen.set(url, index);
    const merchantId = entry.merchantId ?? inferMerchantId(url, merchants);
    if (!merchantId) {
      issues.push(`${label}: can't tell which merchant ${url} belongs to. Add "merchantId" (an id from merchants.json).`);
      return;
    }
    if (!byId.has(merchantId)) {
      issues.push(`${label}: unknown merchantId "${merchantId}"`);
      return;
    }
    result.push({
      url,
      merchantId,
      enabled: entry.enabled,
      ...(entry.label && { label: entry.label }),
      ...(entry.render && { render: true }),
      ...(entry.notes && { notes: entry.notes }),
    });
  });

  if (issues.length) throw new DataValidationError(issues);
  return result;
}

const statusSchema = z.object({
  merchantId: z.string(),
  origin: z.enum(["listed", "discovered"]),
  checkedOn: z.string().refine(isValidIsoDate),
  result: z.enum(["ok", "unchanged", "no-offers", "no-text", "blocked", "error"]),
  offers: z.number().int().min(0),
  extractor: z.string().optional(),
  finalUrl: z.string().refine(isHttpsUrl).optional(),
  message: z.string().max(300).optional(),
  via: z.string().refine(isHttpsUrl).optional(),
});

/** Status is machine-written; invalid entries are dropped rather than failing the build. */
export function readSourceStatus(raw: unknown): Record<string, SourceStatus> {
  const pages = (raw as { pages?: unknown } | null)?.pages;
  if (!pages || typeof pages !== "object") return {};
  const out: Record<string, SourceStatus> = {};
  for (const [url, value] of Object.entries(pages as Record<string, unknown>)) {
    const parsed = statusSchema.safeParse(value);
    if (parsed.success && isHttpsUrl(url)) out[url] = parsed.data;
  }
  return out;
}
