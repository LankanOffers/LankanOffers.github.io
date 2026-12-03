/**
 * npm run refresh [-- --all] [-- --dry-run]
 *
 * The autonomous update step (run every 3 hours by .github/workflows/update.yml):
 *  1. runs the enabled adapters (official-pages: free rule-based extraction, or AI
 *     through GitHub Models / the Claude API when available),
 *  2. replaces their earlier auto-imported offers and adds the new ones,
 *  3. removes a merchant's SAMPLE offers once real offers exist for it,
 *  4. prunes auto-imported offers that ended more than 7 days ago,
 *  5. refuses to write if the result looks like an outage (most auto offers vanished),
 *  6. validates everything with the same rules as the build and writes the files.
 */
import { appendFile, readFile, writeFile } from "node:fs/promises";
import { dedupeOffers } from "./dedupe";
import { fileURLToPath } from "node:url";
import type { Merchant, Offer, OfferUrl, SourceStatus } from "../../src/data/types";
import { readSourceStatus, validateOfferUrls } from "../../src/data/sources";
import { DataValidationError, validateData } from "../../src/data/validate";
import { addDays, colomboDate, daysBetween } from "../../src/lib/dates";
import { getAdapters } from "./adapters";
import { loadState, saveState } from "./state";
import type { AdapterResult, PageReport } from "./types";

const OFFERS = fileURLToPath(new URL("../../src/data/offers.json", import.meta.url));
const MERCHANTS = fileURLToPath(new URL("../../src/data/merchants.json", import.meta.url));
const STATE = fileURLToPath(new URL("./state.json", import.meta.url));
const OFFER_URLS = fileURLToPath(new URL("../../src/data/offer-urls.json", import.meta.url));
const SOURCE_STATUS = fileURLToPath(new URL("../../src/data/source-status.json", import.meta.url));

/** Status entries for pages that are neither listed nor seen for this long are dropped. */
export const STATUS_KEEP_DAYS = 14;

/**
 * Pure: next contents of source-status.json. This run's reports win; earlier entries
 * are kept for listed URLs, and for other pages until they are STATUS_KEEP_DAYS old
 * (so a temporary outage doesn't wipe the history).
 */
export function buildSourceStatus(
  previous: Record<string, SourceStatus>,
  reports: readonly PageReport[],
  offerUrls: readonly OfferUrl[],
  today: string,
): Record<string, SourceStatus> {
  const next: Record<string, SourceStatus> = {};
  for (const { url, ...report } of reports) {
    next[url] = { ...report, checkedOn: today };
  }
  const listed = new Set(offerUrls.map((u) => u.url));
  for (const [url, status] of Object.entries(previous)) {
    if (next[url]) continue;
    if (listed.has(url) || daysBetween(status.checkedOn, today) <= STATUS_KEEP_DAYS) next[url] = status;
  }
  return Object.fromEntries(Object.entries(next).sort(([a], [b]) => a.localeCompare(b)));
}

export const PRUNE_AFTER_DAYS = 7;

export function mergeOffers(existing: readonly Offer[], incoming: readonly Offer[]): { merged: Offer[]; added: number; updated: number } {
  const byId = new Map(existing.map((o) => [o.id, o]));
  let added = 0;
  let updated = 0;
  for (const offer of incoming) {
    const previous = byId.get(offer.id);
    if (!previous) added++;
    else if (JSON.stringify(previous) !== JSON.stringify(offer)) updated++;
    byId.set(offer.id, offer);
  }
  return { merged: [...byId.values()], added, updated };
}

export interface ApplyOutcome {
  offers: Offer[];
  added: number;
  updated: number;
  removed: number;
  pruned: number;
  samplesRemoved: number;
  /** Set when the change looks unsafe; nothing should be written. */
  blocked?: string;
}

const isAuto = (o: Offer) => o.id.startsWith("auto-");

/** Pure: applies adapter results to the current offers. */
export function applyResults(existing: readonly Offer[], results: readonly AdapterResult[], today: string): ApplyOutcome {
  let current = [...existing];
  let removed = 0;
  let added = 0;
  let updated = 0;
  for (const result of results) {
    if (result.confirms) {
      current = current.map((o) => (isAuto(o) && o.lastVerified < today && result.confirms!(o) ? { ...o, lastVerified: today } : o));
    }
    const incomingIds = new Set(result.offers.map((o) => o.id));
    const before = current.length;
    if (result.replaces) current = current.filter((o) => incomingIds.has(o.id) || !result.replaces!(o));
    removed += before - current.length;
    const merged = mergeOffers(current, result.offers);
    current = merged.merged;
    added += merged.added;
    updated += merged.updated;
  }

  // A listing copy found this run and the offer-page copy kept from an earlier run are one offer.
  const beforeDedupe = current.length;
  current = dedupeOffers(current);
  removed += beforeDedupe - current.length;

  // Once real offers exist for a publisher, its sample offers would only mislead.
  const withRealOffers = new Set(current.filter((o) => isAuto(o) && (!o.validUntil || o.validUntil >= today)).map((o) => o.merchantId));
  const beforeSamples = current.length;
  current = current.filter((o) => !(o.isSample && withRealOffers.has(o.merchantId)));
  const samplesRemoved = beforeSamples - current.length;

  const cutoff = addDays(today, -PRUNE_AFTER_DAYS);
  const beforePrune = current.length;
  current = current.filter((o) => !(isAuto(o) && o.validUntil !== null && o.validUntil < cutoff));
  const pruned = beforePrune - current.length;

  // Outage guard: if most still-valid auto offers disappeared at once, a site or the
  // extractor probably failed. Keep the old data and let a human look.
  const liveBefore = existing.filter((o) => isAuto(o) && (!o.validUntil || o.validUntil >= today));
  const remainingIds = new Set(current.map((o) => o.id));
  const vanished = liveBefore.filter((o) => !remainingIds.has(o.id)).length;
  const blocked =
    liveBefore.length >= 10 && vanished > liveBefore.length / 2
      ? `${vanished} of ${liveBefore.length} current auto-imported offers would disappear in one run`
      : undefined;

  return { offers: current, added, updated, removed, pruned, samplesRemoved, blocked };
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const runAll = args.has("--all");
  const dryRun = args.has("--dry-run");
  const lines: string[] = [];
  const log = (line: string) => {
    lines.push(line);
    console.log(line);
  };

  const rawMerchants: unknown = JSON.parse(await readFile(MERCHANTS, "utf8"));
  const originalText = await readFile(OFFERS, "utf8");
  const { merchants, offers: existing } = validateData(rawMerchants, JSON.parse(originalText));
  const offerUrls = validateOfferUrls(JSON.parse(await readFile(OFFER_URLS, "utf8")), merchants);
  const statusText = await readFile(SOURCE_STATUS, "utf8").catch(() => '{"pages":{}}');
  const previousStatus = readSourceStatus(JSON.parse(statusText));
  const state = await loadState(STATE);
  const stateBefore = JSON.stringify(state);
  const today = colomboDate(new Date());
  log(`Autonomous refresh for ${today} (Asia/Colombo). Listed offer URLs: ${offerUrls.filter((u) => u.enabled).length} enabled of ${offerUrls.length}.`);

  const selected = getAdapters().filter((a) => runAll || a.enabled);
  if (selected.length === 0) {
    log("No enabled adapters (see scripts/refresh/adapters/index.ts).");
  }

  const results: AdapterResult[] = [];
  let failures = 0;
  for (const adapter of selected) {
    log(`\n## ${adapter.id}: ${adapter.source}`);
    try {
      results.push(await adapter.fetchOffers({ merchants: merchants as Merchant[], existing, state, today, log, offerUrls }));
    } catch (error) {
      failures++;
      log(`✖ ${adapter.id} failed: ${(error as Error).message}`);
    }
  }

  const outcome = applyResults(existing, results, today);
  log(
    `\nResult: ${outcome.added} added, ${outcome.updated} updated, ${outcome.removed} replaced/removed, ` +
      `${outcome.samplesRemoved} sample offers retired, ${outcome.pruned} expired auto offers pruned, ${outcome.offers.length} total.`,
  );

  if (outcome.blocked) {
    log(`⚠ Not saving: ${outcome.blocked}. Existing data is kept; check the log above.`);
  } else {
    validateData(rawMerchants, outcome.offers); // throws with a readable list if anything is wrong
    const nextText = `${JSON.stringify(outcome.offers, null, 2)}\n`;
    const status = buildSourceStatus(previousStatus, results.flatMap((r) => r.reports ?? []), offerUrls, today);
    const nextStatusText = `${JSON.stringify({ pages: status }, null, 2)}\n`;
    if (dryRun) log("Dry run: nothing written.");
    else {
      if (nextText !== originalText) await writeFile(OFFERS, nextText);
      if (JSON.stringify(state) !== stateBefore) await saveState(STATE, state);
      if (nextStatusText !== statusText) await writeFile(SOURCE_STATUS, nextStatusText);
    }
  }

  if (process.env.GITHUB_STEP_SUMMARY) {
    await appendFile(process.env.GITHUB_STEP_SUMMARY, `### Offer refresh\n\n\`\`\`\n${lines.join("\n")}\n\`\`\`\n`);
  }
  if (failures > 0) process.exitCode = 1;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  main().catch((error: unknown) => {
    console.error(error instanceof DataValidationError ? `✖ ${error.message}` : error);
    process.exit(1);
  });
}
