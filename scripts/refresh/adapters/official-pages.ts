import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { Offer } from "../../../src/data/types";
import { normalizeUrl } from "../../../src/data/sources";
import {
  discoverOfferDetailLinks,
  discoverPromoPages,
  isSameSite,
  parseSitemap,
  parseSitemapDirectives,
  pickChildSitemaps,
  promoPagesFromSitemap,
} from "../discover";
import { acceptExtracted, createClaudeExtractor, shortHash, type Extractor } from "../extract";
import { createGitHubModelsExtractor, GitHubModelsError } from "../github-models";
import { extractLinks, htmlToText } from "../html";
import { politeFetch, type FetchedPage } from "../http";
import { createRenderer, type Renderer } from "../render";
import { extractDetailWithRules, extractWithRules, RULES_ID } from "../rules";
import type { AdapterContext, AdapterResult, OfferAdapter, PageReport } from "../types";

/**
 * Reads every merchant's and bank's own website: finds their offer/promotion pages
 * from links on the homepage, skips pages whose text hasn't changed since the last
 * run, and extracts offers from the ones that did. Each extracted offer is verified
 * against the page text before it is kept.
 *
 * Extraction, best available first (all but the first are free):
 *  1. Claude API, when ANTHROPIC_API_KEY is set,
 *  2. GitHub Models, when running in GitHub Actions (uses the workflow's GITHUB_TOKEN),
 *  3. built-in rules (no AI, no key, no limits): always available, and used whenever
 *     an AI call fails or this run's AI budget is spent. Pages read by rules are
 *     re-read with AI on a later run.
 */

const SourcesSchema = z.object({
  $comment: z.string().optional(),
  maxPagesPerSource: z.number().int().min(1).max(10).default(3),
  /** Merchants whose homepage is not searched for offer pages (listed URLs are still read). */
  disabled: z.array(z.string()).default([]),
  /** Individual offer pages followed from listing pages, per merchant per run. */
  maxDetailPages: z.number().int().min(0).max(60).default(25),
  /** Offer pages followed from a listing opened in the headless browser (such listings link every offer). */
  maxRenderedDetailPages: z.number().int().min(0).max(400).default(200),
  /** Sites read at the same time. */
  concurrency: z.number().int().min(1).max(16).default(6),
});
export type SourcesConfig = z.infer<typeof SourcesSchema>;

const SOURCES_FILE = fileURLToPath(new URL("../sources.json", import.meta.url));

export async function loadSources(path = SOURCES_FILE): Promise<SourcesConfig> {
  return SourcesSchema.parse(JSON.parse(await readFile(path, "utf8")));
}

/** Pages with less text than this are probably rendered by JavaScript; nothing to read. */
const MIN_TEXT_CHARS = 200;

export type ExtractorName = "claude" | "github-models" | typeof RULES_ID;

export interface AiExtractor {
  name: Exclude<ExtractorName, "rules">;
  extract: Extractor;
  /** Most pages this extractor may read in one run. */
  budget: number;
}

const RANK: Record<string, number> = { rules: 0, "github-models": 1, claude: 1 };
const rankOf = (name: string | undefined) => RANK[(name ?? "rules").split("@")[0]!] ?? 0;
/** Pages read with an older version of the rules are read again. */
const isOutdated = (name: string | undefined) => (name ?? "rules").startsWith("rules") && name !== RULES_ID;
/** Errors that mean AI won't work for the rest of this run (quota, permission, configuration). */
const FATAL_AI_STATUS = [401, 403, 404, 413, 429];
const MAX_AI_FAILURES = 3;

/** Picks the AI extractor from the environment (REFRESH_EXTRACTOR=auto|claude|github-models|rules). */
export function chooseAiExtractor(env: Record<string, string | undefined> = process.env, log: (line: string) => void = () => {}): AiExtractor | null {
  const wanted = (env.REFRESH_EXTRACTOR || "auto").toLowerCase();
  const maxCalls = Number(env.REFRESH_MAX_MODEL_CALLS) || 0;
  const useClaude = wanted === "claude" || (wanted === "auto" && Boolean(env.ANTHROPIC_API_KEY));
  if (useClaude && env.ANTHROPIC_API_KEY) {
    return { name: "claude", extract: createClaudeExtractor({ model: env.REFRESH_MODEL }), budget: maxCalls || 40 };
  }
  const useGitHub = wanted === "github-models" || (wanted === "auto" && env.GITHUB_ACTIONS === "true");
  if (useGitHub && env.GITHUB_TOKEN) {
    return {
      name: "github-models",
      extract: createGitHubModelsExtractor({ token: env.GITHUB_TOKEN, model: env.GITHUB_MODELS_MODEL, log }),
      // The free tier allows a limited number of requests per day; 8 runs × 12 stays well inside it.
      budget: maxCalls || 12,
    };
  }
  if (wanted !== "rules" && wanted !== "auto") log(`Extractor "${wanted}" is not available here; using the built-in rules.`);
  return null;
}

/** Offer pages listed in a site's sitemap (declared in robots.txt, or /sitemap.xml). Never throws. */
async function sitemapPromoPages(
  homepage: string,
  fetchPage: (url: string) => Promise<FetchedPage>,
  max: number,
  log: (line: string) => void,
  name: string,
): Promise<string[]> {
  const origin = new URL(homepage).origin;
  const read = async (url: string) => {
    try {
      return (await fetchPage(url)).body;
    } catch {
      return null;
    }
  };
  const robots = await read(`${origin}/robots.txt`);
  const roots = robots ? parseSitemapDirectives(robots) : [];
  if (roots.length === 0) roots.push(`${origin}/sitemap.xml`);
  const urls: string[] = [];
  for (const root of roots.slice(0, 3)) {
    const xml = await read(root);
    if (!xml) continue;
    const parsed = parseSitemap(xml);
    if (!parsed.index) urls.push(...parsed.urls);
    else
      for (const child of pickChildSitemaps(parsed.urls, 4)) {
        const childXml = await read(child);
        if (childXml) urls.push(...parseSitemap(childXml).urls);
      }
  }
  const found = promoPagesFromSitemap(urls, homepage, max);
  if (found.length > 0) log(`- ${name}: ${found.length} offer page(s) found in the sitemap`);
  return found;
}

export interface OfficialPagesOptions {
  /** Pass null to force rules only; leave undefined to choose from the environment. */
  ai?: AiExtractor | null;
  fetchPage?: (url: string) => Promise<FetchedPage>;
  /** Headless browser for pages marked "render" (created on demand when not given). */
  renderer?: Renderer | null;
  /** Settings; missing fields get their defaults. */
  sources?: z.input<typeof SourcesSchema>;
}

export async function refreshOfficialPages(ctx: AdapterContext, options: OfficialPagesOptions = {}): Promise<AdapterResult> {
  const { merchants, state, today, log } = ctx;
  const sources = options.sources ? SourcesSchema.parse(options.sources) : await loadSources();
  const fetchPage = options.fetchPage ?? ((url: string) => politeFetch(url));
  const ai = options.ai === undefined ? chooseAiExtractor(process.env, log) : options.ai;
  log(`Extraction: ${ai ? `${ai.name} (up to ${ai.budget} pages this run), then built-in rules` : "built-in rules (free, no AI)"}`);

  const offers: Offer[] = [];
  /** Pages re-extracted this run: their old auto offers are replaced. */
  const reprocessed = new Set<string>();
  /** Pages re-read unchanged: their auto offers are confirmed for today. */
  const confirmed = new Set<string>();
  /** Merchants whose homepage and every promo page loaded: auto offers from pages no longer linked are dropped. */
  const fullyChecked = new Map<string, Set<string>>();
  let aiCalls = 0;
  let aiDisabled = ai === null;
  let aiFailures = 0;
  let rejected = 0;

  const reports: PageReport[] = [];
  const listedByMerchant = new Map<string, string[]>();
  const renderUrls = new Set<string>();
  for (const entry of ctx.offerUrls ?? []) {
    if (!entry.enabled) continue;
    listedByMerchant.set(entry.merchantId, [...(listedByMerchant.get(entry.merchantId) ?? []), entry.url]);
    if (entry.render) renderUrls.add(entry.url);
  }
  // A headless browser is started only when some listed page needs it.
  let renderer: Renderer | null | undefined = options.renderer;
  const ownRenderer = renderer === undefined && renderUrls.size > 0;
  if (ownRenderer) renderer = await createRenderer(log);
  const load = async (url: string, render: boolean | undefined): Promise<FetchedPage> =>
    render && renderer ? renderer.render(url) : fetchPage(url);
  const existingCount = (url: string, finalUrl: string) =>
    ctx.existing.filter((o) => o.id.startsWith("auto-") && (o.sourceUrl === url || o.sourceUrl === finalUrl)).length;

  const processMerchant = async (merchant: (typeof merchants)[number]): Promise<void> => {
    const listed = listedByMerchant.get(merchant.id) ?? [];
    const pages = new Map<string, "listed" | "discovered">(listed.map((url) => [url, "listed"]));
    let homepageLoaded = true;
    if (sources.disabled.includes(merchant.id)) {
      log(`- ${merchant.name}: homepage search disabled in sources.json${listed.length ? "; reading listed URLs only" : ""}`);
      homepageLoaded = false;
    } else {
      try {
        const home = await fetchPage(merchant.website);
        for (const url of discoverPromoPages(extractLinks(home.body, home.url), home.url, sources.maxPagesPerSource)) {
          const key = normalizeUrl(url);
          if (!pages.has(key)) pages.set(key, "discovered");
        }
        // Homepages built with JavaScript show no links; the site's own sitemap still lists its pages.
        if (pages.size === listed.length) {
          for (const url of await sitemapPromoPages(home.url, fetchPage, sources.maxPagesPerSource, log, merchant.name)) {
            const key = normalizeUrl(url);
            if (!pages.has(key)) pages.set(key, "discovered");
          }
        }
      } catch (error) {
        log(`- ${merchant.name}: homepage not readable (${(error as Error).message})`);
        homepageLoaded = false;
      }
    }
    if (pages.size === 0) {
      if (homepageLoaded) log(`- ${merchant.name}: no offer pages found`);
      return;
    }

    const seen = new Set<string>();
    let allLoaded = homepageLoaded;
    interface QueuedPage {
      url: string;
      origin: "listed" | "discovered";
      /** For an offer's own page: the listing page it was linked from, and that page's lines (site chrome). */
      via?: string;
      chrome?: readonly string[];
      /** Open in the headless browser (listed with "render", or found on such a page). */
      render?: boolean;
    }
    const queue: QueuedPage[] = [...pages].map(([url, origin]) => ({ url, origin, render: renderUrls.has(url) }));
    const queued = new Set(queue.map((q) => q.url));
    let detailCount = 0;
    for (let qi = 0; qi < queue.length; qi++) {
      const { url: pageUrl, origin, via, chrome, render } = queue[qi]!;
      const report = (result: PageReport["result"], extra: Partial<PageReport> = {}) =>
        reports.push({ url: pageUrl, merchantId: merchant.id, origin, result, offers: 0, ...(via && { via }), ...extra });
      let page: FetchedPage;
      try {
        page = await load(pageUrl, render);
      } catch (error) {
        allLoaded = false;
        const message = (error as Error).message;
        log(`- ${merchant.name}: ${pageUrl} not readable (${message})`);
        report(/robots\.txt|answered 40[13]|answered 429|bypass/.test(message) ? "blocked" : "error", { message: message.slice(0, 300) });
        continue;
      }
      seen.add(page.url);
      seen.add(pageUrl);
      const finalUrl = normalizeUrl(page.url) !== pageUrl ? page.url : undefined;
      if (!/html|text\/plain/i.test(page.contentType)) {
        report("no-text", { finalUrl, message: `not a web page (${page.contentType || "unknown type"})` });
        continue;
      }
      const text = htmlToText(page.body);
      if (text.length < MIN_TEXT_CHARS) {
        log(`- ${merchant.name}: ${page.url} has almost no text (probably built with JavaScript), skipped`);
        report("no-text", { finalUrl, message: "The page has almost no text without JavaScript, so offers can't be read from it." });
        continue;
      }
      if (process.env.REFRESH_DUMP_TEXT === "1") {
        const links = extractLinks(page.body, page.url)
          .filter((l) => isSameSite(l.url, merchant.website))
          .map((l) => `${l.url} | ${l.text}`);
        log(`<<<PAGE ${page.url}\n${text.slice(-40_000)}\n<<<LINKS\n${[...new Set(links)].join("\n")}\n>>>PAGE`);
      }
      // Listing pages: queue the individual offer pages they link to.
      const detailLimit = render ? sources.maxRenderedDetailPages : sources.maxDetailPages;
      if (!via && detailLimit > 0) {
        const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
        for (const detail of discoverOfferDetailLinks(extractLinks(page.body, page.url), page.url, detailLimit)) {
          const key = normalizeUrl(detail);
          if (queued.has(key) || detailCount >= detailLimit) continue;
          queued.add(key);
          detailCount++;
          queue.push({ url: key, origin: "discovered", via: pageUrl, chrome: lines, render });
        }
      }
      const hash = shortHash(text);
      const canUseAi = !aiDisabled && ai !== null && aiCalls < ai.budget;
      const target: ExtractorName = canUseAi ? ai!.name : RULES_ID;
      const previous = state.pages[page.url];
      if (previous?.hash === hash && !isOutdated(previous.extractor) && rankOf(previous.extractor) >= rankOf(target)) {
        confirmed.add(page.url);
        log(`- ${merchant.name}: ${page.url} unchanged`);
        report("unchanged", { finalUrl, extractor: previous.extractor, offers: existingCount(pageUrl, page.url) });
        continue;
      }

      const input = { merchant, url: page.url, text, today };
      let used: ExtractorName = RULES_ID;
      let extracted;
      if (canUseAi) {
        aiCalls++;
        try {
          extracted = await ai!.extract(input);
          used = ai!.name;
          aiFailures = 0;
        } catch (error) {
          const status = error instanceof GitHubModelsError ? error.status : undefined;
          aiFailures++;
          log(`    ${ai!.name} failed for ${page.url} (${(error as Error).message}); using built-in rules`);
          // Quota, permission or configuration problems won't fix themselves within this run;
          // other errors (a bad answer for one page) only stop AI after repeated failures.
          if ((status !== undefined && FATAL_AI_STATUS.includes(status)) || aiFailures >= MAX_AI_FAILURES) {
            aiDisabled = true;
            log(`    ${ai!.name} switched off for the rest of this run`);
          }
        }
      }
      extracted ??= chrome ? extractDetailWithRules(input, merchants, chrome) : extractWithRules(input, merchants);

      let kept = 0;
      for (const raw of extracted) {
        const { offer, reason } = acceptExtracted(raw, { merchant, merchants, pageUrl: page.url, pageText: text, today });
        if (offer) {
          offers.push(offer);
          kept++;
        } else {
          rejected++;
          log(`    rejected "${raw.title.slice(0, 60)}": ${reason}`);
        }
      }
      reprocessed.add(page.url);
      state.pages[page.url] = { merchantId: merchant.id, hash, extractor: used };
      log(`- ${merchant.name}: ${page.url} read with ${used} → ${kept} offer(s) kept of ${extracted.length} found`);
      report(kept > 0 ? "ok" : "no-offers", { finalUrl, extractor: used, offers: kept });
    }
    if (allLoaded) fullyChecked.set(merchant.id, seen);
  };

  // Different sites are read in parallel; requests to the same site stay at least 2 s apart.
  const queueOfMerchants = [...merchants];
  const workers = Array.from({ length: Math.min(sources.concurrency, queueOfMerchants.length) }, async () => {
    for (let next = queueOfMerchants.shift(); next; next = queueOfMerchants.shift()) await processMerchant(next);
  });
  try {
    await Promise.all(workers);
  } finally {
    if (ownRenderer) await renderer?.close();
  }

  // Forget hashes of pages no longer linked, so they are re-read if they come back.
  for (const [url, entry] of Object.entries(state.pages)) {
    const seen = fullyChecked.get(entry.merchantId);
    if (seen && !seen.has(url)) delete state.pages[url];
  }

  log(`AI calls: ${aiCalls}. Offers kept: ${offers.length}. Rejected by verification: ${rejected}.`);

  // The same offer is often listed on several of a site's pages (a card on a listing and its own
  // page); keep it once, preferring the copy with more detail (dates).
  const sameOffer = (o: Offer) =>
    [o.merchantId, o.title.toLowerCase(), o.kind, o.discountPercent ?? "", o.discountAmountLKR ?? "", o.emiMonths ?? ""].join("|");
  const detail = (o: Offer) => (o.validUntil ? 2 : 0) + (o.validFrom ? 1 : 0) + (o.minSpendLKR ? 1 : 0);
  const best = new Map<string, Offer>();
  for (const o of offers) {
    const key = sameOffer(o);
    const current = best.get(key);
    if (!current || detail(o) > detail(current)) best.set(key, o);
  }
  const exact = offers.filter((o) => best.get(sameOffer(o)) === o);
  // A listing card often names the shop more briefly than its own page ("Laugfs Supermarkets" vs
  // "Laugfs Supermarkets (Pvt) Limited", "Mzion Hotel" vs "Mzion Hotel Weligama"): the same offer.
  const value = (o: Offer) => [o.merchantId, o.kind, o.discountPercent ?? "", o.discountAmountLKR ?? "", o.emiMonths ?? ""].join("|");
  const unique = exact.filter(
    (o) =>
      !exact.some((other) => {
        if (other === o || value(other) !== value(o)) return false;
        const a = offerName(o.title);
        const b = offerName(other.title);
        if (a.length < 4 || b.length < 4 || !(a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `))) return false;
        // Keep the more detailed copy; on a tie, the one seen first.
        return detail(other) > detail(o) || (detail(other) === detail(o) && exact.indexOf(other) < exact.indexOf(o));
      }),
  );

  return {
    offers: [...new Map(unique.map((o) => [o.id, o])).values()],
    replaces: (offer) => {
      if (!offer.id.startsWith("auto-")) return false;
      if (reprocessed.has(offer.sourceUrl)) return true;
      const seen = fullyChecked.get(offer.merchantId);
      return seen !== undefined && !seen.has(offer.sourceUrl);
    },
    confirms: (offer) => confirmed.has(offer.sourceUrl),
    reports,
  };
}

export function createOfficialPagesAdapter(options: OfficialPagesOptions = {}): OfferAdapter {
  return {
    id: "official-pages",
    source: "promotion pages linked from each merchant's and bank's official website",
    enabled: true,
    fetchOffers: (ctx) => refreshOfficialPages(ctx, options),
  };
}

/** "Laugfs Supermarkets (Pvt) Limited – 20% off" → "laugfs supermarkets". */
export function offerName(title: string): string {
  return title
    .split(" – ")[0]!
    .toLowerCase()
    .replace(/\((?:pvt|private)\)|\b(?:pvt|private|ltd|limited|plc|inc|co|company|group(?:\s+of\s+companies)?)\b\.?/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
