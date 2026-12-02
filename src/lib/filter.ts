import type { Channel, Merchant, MerchantType, Offer, OfferKind } from "@/data/types";
import { isEndingSoon, isValidOn, offerStatus } from "./dates";

export type SortKey = "ending" | "discount" | "verified" | "az";
export type TypeFilter = MerchantType | "all";

export interface FilterState {
  q: string;
  type: TypeFilter;
  merchants: string[];
  banks: string[];
  categories: string[];
  kinds: OfferKind[];
  channels: Channel[];
  validToday: boolean;
  endingSoon: boolean;
  showExpired: boolean;
  myCards: boolean;
  sort: SortKey;
}

export const DEFAULT_FILTERS: FilterState = Object.freeze({
  q: "",
  type: "all",
  merchants: [],
  banks: [],
  categories: [],
  kinds: [],
  channels: [],
  validToday: false,
  endingSoon: false,
  showExpired: false,
  myCards: false,
  sort: "ending",
}) as FilterState;

export interface FilterContext {
  merchantsById: ReadonlyMap<string, Merchant>;
  /** ISO date in Asia/Colombo */
  today: string;
  /** Bank ids the user holds cards for ("My cards"). */
  myCards: readonly string[];
}

/** Lower-case, strip Latin diacritics, collapse whitespace. "Café  ODEL" → "cafe odel". */
export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Banks involved in an offer: listed bankIds plus the publisher when it is a bank. */
export function offerBankIds(offer: Offer, merchantsById: ReadonlyMap<string, Merchant>): string[] {
  const ids = new Set(offer.bankIds);
  if (merchantsById.get(offer.merchantId)?.type === "bank") ids.add(offer.merchantId);
  return [...ids];
}

/** True for offers that need a specific bank's card. */
export function isCardOffer(offer: Offer, merchantsById: ReadonlyMap<string, Merchant>): boolean {
  return offerBankIds(offer, merchantsById).length > 0;
}

/** Merchants (non-bank) where the offer can be used. */
export function offerMerchantIds(offer: Offer, merchantsById: ReadonlyMap<string, Merchant>): string[] {
  const ids = new Set(offer.merchantIds);
  if (merchantsById.get(offer.merchantId)?.type !== "bank") ids.add(offer.merchantId);
  return [...ids];
}

/**
 * Merchant types an offer belongs to. A Sampath card offer at Keells counts as both
 * "bank" and "supermarket", so it shows under either tab.
 */
export function offerTypes(offer: Offer, merchantsById: ReadonlyMap<string, Merchant>): Set<MerchantType> {
  const types = new Set<MerchantType>();
  const publisher = merchantsById.get(offer.merchantId);
  if (publisher) types.add(publisher.type);
  for (const id of offer.merchantIds) {
    const m = merchantsById.get(id);
    if (m) types.add(m.type);
  }
  if (offer.bankIds.length > 0) types.add("bank");
  return types;
}

const searchCache = new WeakMap<Offer, string>();

export function offerSearchText(offer: Offer, merchantsById: ReadonlyMap<string, Merchant>): string {
  const cached = searchCache.get(offer);
  if (cached !== undefined) return cached;
  const names = [offer.merchantId, ...offer.merchantIds, ...offer.bankIds]
    .map((id) => merchantsById.get(id)?.name ?? "")
    .filter(Boolean);
  const text = normalizeText([offer.title, offer.description, offer.category, ...names].join(" "));
  searchCache.set(offer, text);
  return text;
}

function intersects(a: readonly string[], b: readonly string[]): boolean {
  return a.some((x) => b.includes(x));
}

export function matchesFilters(offer: Offer, state: FilterState, ctx: FilterContext): boolean {
  const { merchantsById, today } = ctx;

  if (!state.showExpired && offerStatus(offer, today) === "expired") return false;
  if (state.validToday && !isValidOn(offer, today)) return false;
  if (state.endingSoon && !isEndingSoon(offer, today)) return false;

  if (state.type !== "all" && !offerTypes(offer, merchantsById).has(state.type)) return false;

  if (state.merchants.length > 0) {
    const where = [offer.merchantId, ...offer.merchantIds];
    if (!intersects(where, state.merchants)) return false;
  }

  if (state.banks.length > 0 && !intersects(offerBankIds(offer, merchantsById), state.banks)) return false;

  // "My cards": hide offers that need a card the user doesn't hold. Offers open to
  // everyone (no bank requirement) stay visible. No effect until cards are chosen.
  if (state.myCards && ctx.myCards.length > 0) {
    const banks = offerBankIds(offer, merchantsById);
    if (banks.length > 0 && !intersects(banks, ctx.myCards)) return false;
  }

  if (state.categories.length > 0 && !state.categories.includes(offer.category)) return false;
  if (state.kinds.length > 0 && !state.kinds.includes(offer.kind)) return false;
  if (state.channels.length > 0 && !intersects(offer.channel, state.channels)) return false;

  const query = normalizeText(state.q);
  if (query) {
    const haystack = offerSearchText(offer, merchantsById);
    const terms = query.split(" ");
    if (!terms.every((term) => haystack.includes(term))) return false;
  }

  return true;
}

export function filterOffers(offers: readonly Offer[], state: FilterState, ctx: FilterContext): Offer[] {
  return offers.filter((offer) => matchesFilters(offer, state, ctx));
}

/** Number of user-set filters (search and sort excluded), used for the "Filters (3)" button. */
export function countActiveFilters(state: FilterState): number {
  return (
    (state.type !== "all" ? 1 : 0) +
    state.merchants.length +
    state.banks.length +
    state.categories.length +
    state.kinds.length +
    state.channels.length +
    (state.validToday ? 1 : 0) +
    (state.endingSoon ? 1 : 0) +
    (state.showExpired ? 1 : 0) +
    (state.myCards ? 1 : 0)
  );
}

export function isDefaultState(state: FilterState): boolean {
  return countActiveFilters(state) === 0 && state.q.trim() === "" && state.sort === DEFAULT_FILTERS.sort;
}

export function indexMerchants(merchants: readonly Merchant[]): Map<string, Merchant> {
  return new Map(merchants.map((m) => [m.id, m]));
}
