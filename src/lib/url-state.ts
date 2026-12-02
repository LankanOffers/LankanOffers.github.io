import { CHANNELS, MERCHANT_TYPES, OFFER_KINDS, type Channel, type OfferKind } from "@/data/types";
import { DEFAULT_FILTERS, type FilterState, type SortKey, type TypeFilter } from "./filter";
import { SORT_KEYS } from "./sort";

/**
 * Filter state ⇄ query string. Short keys keep shared links tidy, e.g.
 *   ?q=pizza&type=food&b=hnb,sampath&kind=percent&today=1&sort=discount
 * Defaults are omitted, so the unfiltered home page has no query string.
 */
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CATEGORY = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;
const MAX_LIST = 50;
const MAX_QUERY = 100;

export const OFFER_PARAM = "offer";

function list(params: URLSearchParams, key: string, pattern: RegExp): string[] {
  const raw = params.get(key);
  if (!raw) return [];
  const values = raw
    .split(",")
    .map((v) => v.trim())
    .filter((v) => pattern.test(v));
  return [...new Set(values)].slice(0, MAX_LIST);
}

function enumList<T extends string>(params: URLSearchParams, key: string, allowed: readonly T[]): T[] {
  return list(params, key, /^[a-z_]+$/).filter((v): v is T => (allowed as readonly string[]).includes(v));
}

function flag(params: URLSearchParams, key: string): boolean {
  const v = params.get(key);
  return v === "1" || v === "true";
}

export function decodeFilters(input: string | URLSearchParams): FilterState {
  const params = typeof input === "string" ? new URLSearchParams(input) : input;
  const type = params.get("type");
  const sort = params.get("sort");
  return {
    q: (params.get("q") ?? "").slice(0, MAX_QUERY),
    type: type && (MERCHANT_TYPES as readonly string[]).includes(type) ? (type as TypeFilter) : DEFAULT_FILTERS.type,
    merchants: list(params, "m", ID),
    banks: list(params, "b", ID),
    categories: list(params, "cat", CATEGORY),
    kinds: enumList<OfferKind>(params, "kind", OFFER_KINDS),
    channels: enumList<Channel>(params, "ch", CHANNELS),
    validToday: flag(params, "today"),
    endingSoon: flag(params, "soon"),
    showExpired: flag(params, "expired"),
    myCards: flag(params, "mine"),
    sort: sort && (SORT_KEYS as readonly string[]).includes(sort) ? (sort as SortKey) : DEFAULT_FILTERS.sort,
  };
}

export function encodeFilters(state: FilterState): URLSearchParams {
  const params = new URLSearchParams();
  const q = state.q.trim();
  if (q) params.set("q", q.slice(0, MAX_QUERY));
  if (state.type !== DEFAULT_FILTERS.type) params.set("type", state.type);
  if (state.merchants.length) params.set("m", state.merchants.join(","));
  if (state.banks.length) params.set("b", state.banks.join(","));
  if (state.categories.length) params.set("cat", state.categories.join(","));
  if (state.kinds.length) params.set("kind", state.kinds.join(","));
  if (state.channels.length) params.set("ch", state.channels.join(","));
  if (state.validToday) params.set("today", "1");
  if (state.endingSoon) params.set("soon", "1");
  if (state.showExpired) params.set("expired", "1");
  if (state.myCards) params.set("mine", "1");
  if (state.sort !== DEFAULT_FILTERS.sort) params.set("sort", state.sort);
  return params;
}

/** Query string including the leading "?" (or "" when there is nothing to encode). */
export function toSearchString(state: FilterState, offerId?: string | null): string {
  const params = encodeFilters(state);
  if (offerId && ID.test(offerId)) params.set(OFFER_PARAM, offerId);
  const s = params.toString().replace(/%2C/g, ",");
  return s ? `?${s}` : "";
}

export function readOfferParam(input: string | URLSearchParams): string | null {
  const params = typeof input === "string" ? new URLSearchParams(input) : input;
  const id = params.get(OFFER_PARAM);
  return id && ID.test(id) ? id : null;
}
