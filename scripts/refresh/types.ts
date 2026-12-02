import type { Offer } from "../../src/data/types";

/**
 * One adapter per source (a merchant's or bank's public promotions page, RSS or
 * JSON feed). See scripts/refresh/README.md for the rules every adapter follows.
 */
export interface OfferAdapter {
  /** kebab-case, e.g. "example-fixture" */
  id: string;
  /** Human description of the source, including the URL(s) it reads. */
  source: string;
  /** Adapters are opt-in. Only enabled adapters run in the scheduled workflow. */
  enabled: boolean;
  /** Returns offers in the app's schema. Must set lastVerified to today and sourceUrl to the official page. */
  fetchOffers(): Promise<Offer[]>;
}
