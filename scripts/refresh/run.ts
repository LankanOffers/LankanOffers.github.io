/**
 * npm run refresh [-- --all] [-- --dry-run]
 *
 * Runs the enabled adapters, upserts their offers into src/data/offers.json
 * (matched by id), validates the merged data with the same rules as the build,
 * and writes the file. The scheduled GitHub workflow then opens a pull request
 * for a human to review. Nothing is ever committed straight to main.
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Offer } from "../../src/data/types";
import { DataValidationError, validateData } from "../../src/data/validate";
import { adapters } from "./adapters";

const OFFERS = fileURLToPath(new URL("../../src/data/offers.json", import.meta.url));
const MERCHANTS = fileURLToPath(new URL("../../src/data/merchants.json", import.meta.url));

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

async function main() {
  const args = new Set(process.argv.slice(2));
  const runAll = args.has("--all");
  const dryRun = args.has("--dry-run");

  const merchants: unknown = JSON.parse(await readFile(MERCHANTS, "utf8"));
  const existing = validateData(merchants, JSON.parse(await readFile(OFFERS, "utf8"))).offers;

  const selected = adapters.filter((a) => runAll || a.enabled);
  if (selected.length === 0) {
    console.log("No enabled adapters. Enable one in scripts/refresh/adapters/index.ts (see README.md).");
    return;
  }

  const incoming: Offer[] = [];
  let failures = 0;
  for (const adapter of selected) {
    try {
      const offers = await adapter.fetchOffers();
      console.log(`✔ ${adapter.id}: ${offers.length} offers from ${adapter.source}`);
      incoming.push(...offers);
    } catch (error) {
      failures++;
      console.error(`✖ ${adapter.id}: ${(error as Error).message}`);
    }
  }

  const { merged, added, updated } = mergeOffers(existing, incoming);
  validateData(merchants, merged); // throws with a readable list if anything is wrong
  console.log(`Merged: ${added} added, ${updated} updated, ${merged.length} total.`);

  if (dryRun) console.log("Dry run: offers.json not written.");
  else if (added + updated > 0) await writeFile(OFFERS, `${JSON.stringify(merged, null, 2)}\n`);
  if (failures > 0) process.exitCode = 1;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  main().catch((error: unknown) => {
    console.error(error instanceof DataValidationError ? `✖ ${error.message}` : error);
    process.exit(1);
  });
}
