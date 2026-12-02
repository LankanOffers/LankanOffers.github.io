import type { Merchant, Offer } from "../../src/data/types";
import type { RefreshState } from "./state";

export interface AdapterContext {
  merchants: Merchant[];
  /** Current offers (already validated). */
  existing: Offer[];
  /** Page hashes from earlier runs; adapters may update it. */
  state: RefreshState;
  /** ISO date in Asia/Colombo. */
  today: string;
  log: (line: string) => void;
}

export interface AdapterResult {
  offers: Offer[];
  /** Existing offers for which this returns true are removed before the new offers are added. */
  replaces?: (offer: Offer) => boolean;
  /** Existing offers for which this returns true were re-checked unchanged today (lastVerified is updated). */
  confirms?: (offer: Offer) => boolean;
}

/**
 * One adapter per source (a merchant's or bank's public promotions pages, RSS or
 * JSON feed). See scripts/refresh/README.md for the rules every adapter follows.
 */
export interface OfferAdapter {
  /** kebab-case, e.g. "official-pages" */
  id: string;
  /** Human description of the source. */
  source: string;
  /** Only enabled adapters run (or all with --all). */
  enabled: boolean;
  /** Returns offers in the app's schema. Must set lastVerified to today and sourceUrl to the official page. */
  fetchOffers(ctx: AdapterContext): Promise<AdapterResult>;
}
