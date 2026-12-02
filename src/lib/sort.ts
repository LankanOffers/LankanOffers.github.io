import type { Offer } from "@/data/types";
import type { SortKey } from "./filter";
import { offerStatus } from "./dates";

export const SORT_KEYS: readonly SortKey[] = ["ending", "discount", "verified", "az"];

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

/** Expired offers always sink to the bottom; then null end dates come after dated ones. */
function compareEnding(a: Offer, b: Offer, today: string): number {
  const aExpired = offerStatus(a, today) === "expired";
  const bExpired = offerStatus(b, today) === "expired";
  if (aExpired !== bExpired) return aExpired ? 1 : -1;
  if (aExpired && bExpired) return (b.validUntil ?? "").localeCompare(a.validUntil ?? "");
  if (a.validUntil === b.validUntil) return 0;
  if (a.validUntil === null) return 1;
  if (b.validUntil === null) return -1;
  return a.validUntil.localeCompare(b.validUntil);
}

function percentOf(offer: Offer): number {
  return offer.discountPercent ?? -1;
}

export function compareOffers(a: Offer, b: Offer, key: SortKey, today: string): number {
  let result = 0;
  switch (key) {
    case "ending":
      result = compareEnding(a, b, today);
      break;
    case "discount":
      result = percentOf(b) - percentOf(a);
      if (result === 0) result = compareEnding(a, b, today);
      break;
    case "verified":
      result = b.lastVerified.localeCompare(a.lastVerified);
      if (result === 0) result = compareEnding(a, b, today);
      break;
    case "az":
      result = collator.compare(a.title, b.title);
      break;
  }
  return result !== 0 ? result : a.id.localeCompare(b.id);
}

/** Returns a new, sorted array. Ties are broken by id so the order is stable everywhere. */
export function sortOffers(offers: readonly Offer[], key: SortKey, today: string): Offer[] {
  return [...offers].sort((a, b) => compareOffers(a, b, key, today));
}
