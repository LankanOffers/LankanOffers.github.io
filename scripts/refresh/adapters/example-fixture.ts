import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Offer } from "../../../src/data/types";
import { colomboDate } from "../../../src/lib/dates";
import type { AdapterResult, OfferAdapter } from "../types";

/**
 * Example adapter. Reads a local fixture instead of a website, so it is safe to
 * run anywhere. A real adapter would call politeFetch() from ../http.ts on an
 * official feed or promotions page and map the result the same way.
 */
interface FixtureRecord {
  merchant: string;
  slug: string;
  headline: string;
  summary: string;
  percent: number;
  weekend: boolean;
  starts: string;
  ends: string;
}

const FIXTURE = fileURLToPath(new URL("../fixtures/example-offers.json", import.meta.url));
const MERCHANT_WEBSITES: Record<string, string> = { keells: "https://www.keellssuper.com" };

export const exampleFixtureAdapter: OfferAdapter = {
  id: "example-fixture",
  source: "scripts/refresh/fixtures/example-offers.json (local file, no network)",
  // Leave disabled: enabling it would add fixture offers to the real data.
  enabled: false,
  async fetchOffers(): Promise<AdapterResult> {
    const records = JSON.parse(await readFile(FIXTURE, "utf8")) as FixtureRecord[];
    const today = colomboDate(new Date());
    const offers: Offer[] = records.map((r) => ({
      id: `${r.merchant}-${r.slug}`,
      merchantId: r.merchant,
      title: r.headline.slice(0, 80),
      description: r.summary.slice(0, 280),
      kind: "percent",
      discountPercent: r.percent,
      bankIds: [],
      merchantIds: [],
      ...(r.weekend ? { days: ["sat", "sun"] as Offer["days"] } : {}),
      channel: ["in_store"],
      category: "groceries",
      validFrom: r.starts,
      validUntil: r.ends,
      sourceUrl: MERCHANT_WEBSITES[r.merchant] ?? "https://example.com",
      lastVerified: today,
      terms: "Fixture data for testing the refresh pipeline. Not a real offer.",
      isSample: true,
    }));
    return { offers };
  },
};
