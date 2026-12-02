import type { Offer, Weekday } from "@/data/types";

/** Sri Lanka uses a single time zone (UTC+05:30) with no daylight saving. */
export const TIME_ZONE = "Asia/Colombo";

const WEEKDAY_BY_INDEX: readonly Weekday[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

const colomboDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Calendar date (YYYY-MM-DD) in Asia/Colombo for the given instant. */
export function colomboDate(now: Date): string {
  const parts = colomboDateFormatter.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function isoToUtcMs(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
}

/** Day of the week for an ISO calendar date. */
export function weekdayOf(iso: string): Weekday {
  return WEEKDAY_BY_INDEX[new Date(isoToUtcMs(iso)).getUTCDay()] as Weekday;
}

/** Whole days from `from` to `to` (both ISO dates). Positive when `to` is later. */
export function daysBetween(from: string, to: string): number {
  return Math.round((isoToUtcMs(to) - isoToUtcMs(from)) / 86_400_000);
}

export function addDays(iso: string, days: number): string {
  return new Date(isoToUtcMs(iso) + days * 86_400_000).toISOString().slice(0, 10);
}

export type OfferStatus = "upcoming" | "active" | "expired";

/** Offers run from the start of validFrom to the end of validUntil (Colombo calendar days). */
export function offerStatus(offer: Pick<Offer, "validFrom" | "validUntil">, today: string): OfferStatus {
  if (offer.validUntil && offer.validUntil < today) return "expired";
  if (offer.validFrom && offer.validFrom > today) return "upcoming";
  return "active";
}

export function isExpired(offer: Pick<Offer, "validFrom" | "validUntil">, today: string): boolean {
  return offerStatus(offer, today) === "expired";
}

/** Days left until validUntil (0 = ends today), or null when there is no end date. */
export function daysUntilEnd(offer: Pick<Offer, "validUntil">, today: string): number | null {
  return offer.validUntil ? daysBetween(today, offer.validUntil) : null;
}

/** True when the offer can be used on `today`: within its date range and on an allowed weekday. */
export function isValidOn(offer: Pick<Offer, "validFrom" | "validUntil" | "days">, today: string): boolean {
  if (offerStatus(offer, today) !== "active") return false;
  if (!offer.days || offer.days.length === 0) return true;
  return offer.days.includes(weekdayOf(today));
}

/** Active offers that end within `withinDays` days (inclusive). */
export function isEndingSoon(offer: Pick<Offer, "validFrom" | "validUntil">, today: string, withinDays = 7): boolean {
  if (offerStatus(offer, today) === "expired" || !offer.validUntil) return false;
  const left = daysBetween(today, offer.validUntil);
  return left >= 0 && left <= withinDays;
}

export const STALE_AFTER_DAYS = 14;

/** An offer is "may be outdated" when it was last verified more than 14 days ago. */
export function isStale(offer: Pick<Offer, "lastVerified">, today: string, maxAgeDays = STALE_AFTER_DAYS): boolean {
  return daysBetween(offer.lastVerified, today) > maxAgeDays;
}
