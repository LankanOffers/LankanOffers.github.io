export type MerchantType = "retail" | "supermarket" | "food" | "travel" | "bank";

export type OfferKind =
  | "percent"
  | "flat"
  | "emi"
  | "bogo"
  | "cashback"
  | "free_delivery"
  | "bundle"
  | "other";

export type Weekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export type Channel = "online" | "in_store" | "app";

export type CardType = "credit" | "debit";

export interface Merchant {
  /** kebab-case, unique, e.g. "keells" */
  id: string;
  name: string;
  type: MerchantType;
  /** https only */
  website: string;
  /** e.g. ["groceries"], ["electronics","appliances"] */
  categories: string[];
}

export interface Offer {
  /** unique, e.g. "keells-sampath-weekend-2026-12" */
  id: string;
  /** the merchant OR bank that publishes it */
  merchantId: string;
  /** ≤ 80 chars */
  title: string;
  /** ≤ 280 chars */
  description: string;
  kind: OfferKind;
  /** percent / cashback */
  discountPercent?: number;
  /** flat */
  discountAmountLKR?: number;
  /** emi */
  emiMonths?: number;
  minSpendLKR?: number;
  /** cap */
  maxDiscountLKR?: number;
  /** participating banks ([] if none) */
  bankIds: string[];
  /** for bank offers: merchants where it applies */
  merchantIds: string[];
  cardTypes?: CardType[];
  /** valid weekdays; omitted = every day */
  days?: Weekday[];
  channel: Channel[];
  /** groceries, electronics, fashion, food, gifts, travel... */
  category: string;
  /** ISO date */
  validFrom: string | null;
  /** ISO date */
  validUntil: string | null;
  /** official verification page, https only */
  sourceUrl: string;
  /** the offer's picture on that page (https), if it has one; shown from the publisher's site */
  imageUrl?: string;
  /** ISO date */
  lastVerified: string;
  terms?: string;
  isSample: boolean;
  featured?: boolean;
}

export const MERCHANT_TYPES: readonly MerchantType[] = ["retail", "supermarket", "food", "travel", "bank"];

export const OFFER_KINDS: readonly OfferKind[] = [
  "percent",
  "flat",
  "emi",
  "bogo",
  "cashback",
  "free_delivery",
  "bundle",
  "other",
];

export const WEEKDAYS: readonly Weekday[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

export const CHANNELS: readonly Channel[] = ["online", "in_store", "app"];

/** A web page listed in src/data/offer-urls.json that the refresh pipeline reads for offers. */
export interface OfferUrl {
  /** Normalised https URL (no #fragment, no trailing slash). */
  url: string;
  /** Merchant or bank the offers belong to (given, or inferred from the URL's site). */
  merchantId: string;
  /** Short name shown on the Offer sources page, e.g. "Card offers". */
  label?: string;
  /** false = keep the entry but don't read it. */
  enabled: boolean;
  /** Open the page in a headless browser (for pages that only show offers after JavaScript runs). */
  render?: boolean;
  notes?: string;
}

export type SourceResult = "ok" | "unchanged" | "no-offers" | "no-text" | "blocked" | "error";

/** Outcome of the last check of a page, written by the refresh pipeline to src/data/source-status.json. */
export interface SourceStatus {
  merchantId: string;
  /** listed = from offer-urls.json; discovered = found from the merchant's homepage links */
  origin: "listed" | "discovered";
  /** ISO date (Asia/Colombo) of the last check. */
  checkedOn: string;
  result: SourceResult;
  /** Offers kept from this page at the last extraction. */
  offers: number;
  extractor?: string;
  /** Final URL after redirects, when different. */
  finalUrl?: string;
  message?: string;
  /** For an offer's own page: the listing page it was found on. */
  via?: string;
}
