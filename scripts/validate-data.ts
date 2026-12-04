/**
 * npm run validate
 *
 * Checks src/data/merchants.json and src/data/offers.json with the same rules as
 * the build (duplicate ids, unknown merchant/bank references, https-only URLs,
 * real ISO dates, validUntil ≥ validFrom, …) and prints a summary.
 * Exits with code 1 when anything is wrong. Runs in CI on every pull request.
 */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { DataValidationError, validateData } from "../src/data/validate";
import { readSourceStatus, validateOfferUrls } from "../src/data/sources";
import { colomboDate, isStale, offerStatus } from "../src/lib/dates";
import type { MerchantType } from "../src/data/types";

async function readJson(relative: string): Promise<unknown> {
  const path = fileURLToPath(new URL(relative, import.meta.url));
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    throw new DataValidationError([`${relative.replace("../", "")}: ${(error as Error).message}`]);
  }
}

async function main() {
  const [rawMerchants, rawOffers] = await Promise.all([
    readJson("../src/data/merchants.json"),
    readJson("../src/data/offers.json"),
  ]);
  const { merchants, offers } = validateData(rawMerchants, rawOffers);
  const offerUrls = validateOfferUrls(await readJson("../src/data/offer-urls.json"), merchants);
  const pageStatus = readSourceStatus(await readJson("../src/data/source-status.json"));
  const today = colomboDate(new Date());
  const byId = new Map(merchants.map((m) => [m.id, m]));

  const merchantsPerType: Record<MerchantType, number> = { retail: 0, supermarket: 0, food: 0, travel: 0, bank: 0 };
  const offersPerType: Record<MerchantType, number> = { retail: 0, supermarket: 0, food: 0, travel: 0, bank: 0 };
  for (const m of merchants) merchantsPerType[m.type]++;
  for (const o of offers) {
    const type = byId.get(o.merchantId)?.type;
    if (type) offersPerType[type]++;
  }

  const status = { active: 0, upcoming: 0, expired: 0 };
  for (const o of offers) status[offerStatus(o, today)]++;
  const stale = offers.filter((o) => offerStatus(o, today) !== "expired" && isStale(o, today));
  const samples = offers.filter((o) => o.isSample).length;

  const pad = (s: string) => s.padEnd(14);
  console.log(`✔ Data is valid (checked on ${today}, Asia/Colombo)\n`);
  console.log(`${pad("Type")}Merchants  Offers (published by this type)`);
  for (const type of Object.keys(merchantsPerType) as MerchantType[]) {
    console.log(`${pad(type)}${String(merchantsPerType[type]).padStart(9)}  ${String(offersPerType[type]).padStart(6)}`);
  }
  console.log(`${pad("total")}${String(merchants.length).padStart(9)}  ${String(offers.length).padStart(6)}\n`);
  console.log(`Active:   ${status.active}`);
  console.log(`Upcoming: ${status.upcoming}`);
  console.log(`Expired:  ${status.expired}`);
  console.log(`Stale (not expired, last verified > 14 days ago): ${stale.length}`);
  console.log(`Sample offers: ${samples}${samples > 0 ? " (the UI shows the sample-data banner)" : ""}`);
  const checked = offerUrls.filter((u) => pageStatus[u.url]).length;
  console.log(`Offer URLs: ${offerUrls.length} listed (${offerUrls.filter((u) => !u.enabled).length} paused, ${checked} checked so far)`);
}

main().catch((error: unknown) => {
  if (error instanceof DataValidationError) {
    console.error(`✖ ${error.message}`);
  } else {
    console.error(error);
  }
  process.exit(1);
});
