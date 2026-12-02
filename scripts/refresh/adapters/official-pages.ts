import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { Merchant, Offer } from "../../../src/data/types";
import { discoverPromoPages, isSameSite } from "../discover";
import { acceptExtracted, createClaudeExtractor, shortHash, type Extractor } from "../extract";
import { extractLinks, htmlToText } from "../html";
import { politeFetch, type FetchedPage } from "../http";
import type { AdapterContext, AdapterResult, OfferAdapter } from "../types";

/**
 * Reads every merchant's and bank's own website: finds their offer/promotion pages
 * from links on the homepage, skips pages whose text hasn't changed since the last
 * run, and asks Claude to extract offers from the ones that did. Each extracted
 * offer is verified against the page text before it is kept.
 */

const SourcesSchema = z.object({
  maxPagesPerSource: z.number().int().min(1).max(10).default(3),
  disabled: z.array(z.string()).default([]),
  extraPages: z.record(z.string(), z.array(z.string())).default({}),
});
export type SourcesConfig = z.infer<typeof SourcesSchema>;

const SOURCES_FILE = fileURLToPath(new URL("../sources.json", import.meta.url));

export async function loadSources(path = SOURCES_FILE): Promise<SourcesConfig> {
  return SourcesSchema.parse(JSON.parse(await readFile(path, "utf8")));
}

/** Pages with less text than this are probably rendered by JavaScript; nothing to read. */
const MIN_TEXT_CHARS = 200;

export interface OfficialPagesOptions {
  extractor?: Extractor;
  fetchPage?: (url: string) => Promise<FetchedPage>;
  sources?: SourcesConfig;
  maxModelCalls?: number;
}

export async function refreshOfficialPages(ctx: AdapterContext, options: OfficialPagesOptions): Promise<AdapterResult> {
  const { merchants, state, today, log } = ctx;
  const sources = options.sources ?? (await loadSources());
  const fetchPage = options.fetchPage ?? ((url: string) => politeFetch(url));
  const extractor = options.extractor ?? createClaudeExtractor({ model: process.env.REFRESH_MODEL });
  const maxModelCalls = options.maxModelCalls ?? 40;

  const offers: Offer[] = [];
  /** Pages re-extracted this run: their old auto offers are replaced. */
  const reprocessed = new Set<string>();
  /** Merchants whose homepage and every promo page loaded: auto offers from pages no longer linked are dropped. */
  const fullyChecked = new Map<string, Set<string>>();
  let modelCalls = 0;
  let rejected = 0;

  for (const merchant of merchants) {
    if (sources.disabled.includes(merchant.id)) {
      log(`- ${merchant.name}: disabled in sources.json`);
      continue;
    }
    let pages: string[];
    let homepageLoaded = true;
    try {
      const home = await fetchPage(merchant.website);
      pages = discoverPromoPages(extractLinks(home.body, home.url), home.url, sources.maxPagesPerSource);
    } catch (error) {
      log(`- ${merchant.name}: homepage not readable (${(error as Error).message})`);
      pages = [];
      homepageLoaded = false;
    }
    for (const extra of sources.extraPages[merchant.id] ?? []) {
      if (extra.startsWith("https://") && isSameSite(extra, merchant.website) && !pages.includes(extra)) pages.push(extra);
    }
    if (pages.length === 0) {
      log(`- ${merchant.name}: no offer pages found`);
      continue;
    }

    const seen = new Set<string>();
    let allLoaded = homepageLoaded;
    for (const pageUrl of pages) {
      let page: FetchedPage;
      try {
        page = await fetchPage(pageUrl);
      } catch (error) {
        allLoaded = false;
        log(`- ${merchant.name}: ${pageUrl} not readable (${(error as Error).message})`);
        continue;
      }
      seen.add(page.url);
      if (!/html|text\/plain/i.test(page.contentType)) continue;
      const text = htmlToText(page.body);
      if (text.length < MIN_TEXT_CHARS) {
        log(`- ${merchant.name}: ${page.url} has almost no text (probably built with JavaScript), skipped`);
        continue;
      }
      const hash = shortHash(text);
      if (state.pages[page.url]?.hash === hash) {
        log(`- ${merchant.name}: ${page.url} unchanged`);
        continue;
      }
      if (modelCalls >= maxModelCalls) {
        allLoaded = false;
        log(`- ${merchant.name}: ${page.url} changed, but this run's limit of ${maxModelCalls} model calls was reached; will retry next run`);
        continue;
      }
      modelCalls++;
      try {
        const extracted = await extractor({ merchant, url: page.url, text, today });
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
        state.pages[page.url] = { merchantId: merchant.id, hash };
        log(`- ${merchant.name}: ${page.url} changed → ${kept} offer(s) kept of ${extracted.length} found`);
      } catch (error) {
        allLoaded = false;
        log(`- ${merchant.name}: extraction failed for ${page.url} (${(error as Error).message})`);
      }
    }
    if (allLoaded) fullyChecked.set(merchant.id, seen);
  }

  // Forget hashes of pages no longer linked, so they are re-read if they come back.
  for (const [url, entry] of Object.entries(state.pages)) {
    const seen = fullyChecked.get(entry.merchantId);
    if (seen && !seen.has(url)) delete state.pages[url];
  }

  log(`Model calls: ${modelCalls}. Offers kept: ${offers.length}. Rejected by verification: ${rejected}.`);

  return {
    offers: dedupe(offers),
    replaces: (offer) => {
      if (!offer.id.startsWith("auto-")) return false;
      if (reprocessed.has(offer.sourceUrl)) return true;
      const seen = fullyChecked.get(offer.merchantId);
      return seen !== undefined && !seen.has(offer.sourceUrl);
    },
  };
}

function dedupe(offers: Offer[]): Offer[] {
  return [...new Map(offers.map((o) => [o.id, o])).values()];
}

export function createOfficialPagesAdapter(options: OfficialPagesOptions = {}): OfferAdapter {
  return {
    id: "official-pages",
    source: "promotion pages linked from each merchant's and bank's official website",
    // Runs only when a Claude API key is configured (GitHub Actions secret ANTHROPIC_API_KEY).
    enabled: Boolean(process.env.ANTHROPIC_API_KEY) || options.extractor !== undefined,
    fetchOffers: (ctx) => refreshOfficialPages(ctx, options),
  };
}

export type { Merchant };
