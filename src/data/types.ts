export type MerchantType = "retail" | "supermarket" | "food" | "bank";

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
  /** ISO date */
  lastVerified: string;
  terms?: string;
  isSample: boolean;
  featured?: boolean;
}

export const MERCHANT_TYPES: readonly MerchantType[] = ["retail", "supermarket", "food", "bank"];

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
