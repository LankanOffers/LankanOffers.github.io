import type { Channel, Offer, Weekday } from "@/data/types";
import { WEEKDAYS } from "@/data/types";
import type { Translate } from "@/i18n";
import { daysBetween, offerStatus, TIME_ZONE } from "./dates";

const lkrNumber = new Intl.NumberFormat("en-LK", { maximumFractionDigits: 0 });

/** 2000 → "2,000" (en-LK grouping). */
export function formatNumberLK(value: number): string {
  return lkrNumber.format(value);
}

/** 2000 → "LKR 2,000". */
export function formatLKR(value: number): string {
  return `LKR ${formatNumberLK(value)}`;
}

function formatPercent(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, "");
}

/** Short, prominent value for the badge: "25% OFF", "LKR 2,000 OFF", "0% EMI · 24 mo", … */
export function valueBadgeText(
  offer: Pick<Offer, "kind" | "discountPercent" | "discountAmountLKR" | "emiMonths">,
  t: Translate,
): string {
  const pct = offer.discountPercent;
  const amount = offer.discountAmountLKR;
  switch (offer.kind) {
    case "percent":
      return pct !== undefined ? t("value.percent", { value: formatPercent(pct) }) : t("value.discount");
    case "flat":
      return amount !== undefined ? t("value.flat", { value: formatNumberLK(amount) }) : t("value.discount");
    case "emi":
      return offer.emiMonths !== undefined ? t("value.emi", { months: offer.emiMonths }) : t("value.emiNoMonths");
    case "bogo":
      return t("value.bogo");
    case "cashback":
      if (pct !== undefined) return t("value.cashbackPercent", { value: formatPercent(pct) });
      if (amount !== undefined) return t("value.cashbackAmount", { value: formatNumberLK(amount) });
      return t("value.cashback");
    case "free_delivery":
      return t("value.freeDelivery");
    case "bundle":
      return pct !== undefined ? t("value.bundlePercent", { value: formatPercent(pct) }) : t("value.bundle");
    case "other":
      if (pct !== undefined) return t("value.percent", { value: formatPercent(pct) });
      if (amount !== undefined) return t("value.flat", { value: formatNumberLK(amount) });
      return t("value.other");
  }
}

/** "Sat · Sun", in Monday-first order. */
export function formatDays(days: readonly Weekday[], t: Translate): string {
  return WEEKDAYS.filter((d) => days.includes(d))
    .map((d) => t(`day.${d}`))
    .join(" · ");
}

export function formatChannels(channels: readonly Channel[], t: Translate): string {
  return channels.map((c) => t(`channel.${c}`)).join(", ");
}

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const dateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: TIME_ZONE,
});

/** ISO timestamp → "2 Dec 2026, 18:30" in Asia/Colombo. */
export function formatColomboDateTime(iso: string): string {
  return dateTimeFormatter.format(new Date(iso));
}

/** "2026-12-31" → "31 Dec 2026". */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return dateFormatter.format(new Date(Date.UTC(y, m - 1, d)));
}

export type ExpiryTone = "neutral" | "warning" | "danger";

export interface ExpiryInfo {
  text: string;
  tone: ExpiryTone;
}

/** "Ends in 3 days" / "Ends today" / "No end date" / "Expired" / "Starts 1 Jan 2027". */
export function expiryInfo(offer: Pick<Offer, "validFrom" | "validUntil">, today: string, t: Translate): ExpiryInfo {
  const status = offerStatus(offer, today);
  if (status === "expired") return { text: t("expiry.expired"), tone: "danger" };
  if (status === "upcoming" && offer.validFrom) {
    const until = daysBetween(today, offer.validFrom);
    return {
      text: until === 1 ? t("expiry.startsTomorrow") : t("expiry.startsOn", { date: formatDate(offer.validFrom) }),
      tone: "neutral",
    };
  }
  if (!offer.validUntil) return { text: t("expiry.noEnd"), tone: "neutral" };
  const left = daysBetween(today, offer.validUntil);
  if (left === 0) return { text: t("expiry.endsToday"), tone: "danger" };
  if (left === 1) return { text: t("expiry.endsTomorrow"), tone: "warning" };
  if (left <= 7) return { text: t("expiry.endsInDays", { count: left }), tone: "warning" };
  return { text: t("expiry.endsOn", { date: formatDate(offer.validUntil) }), tone: "neutral" };
}

export function validityText(offer: Pick<Offer, "validFrom" | "validUntil">, t: Translate): string {
  const { validFrom, validUntil } = offer;
  if (validFrom && validUntil) {
    return validFrom === validUntil
      ? formatDate(validFrom)
      : t("offer.dateRange", { from: formatDate(validFrom), to: formatDate(validUntil) });
  }
  if (validFrom) return t("offer.fromDate", { date: formatDate(validFrom) });
  if (validUntil) return t("offer.untilDate", { date: formatDate(validUntil) });
  return t("offer.anyTime");
}

/** Initials for the monogram avatar: "Cargills Food City" → "CF", "KFC" → "KF", "HNB" → "HN". */
export function initials(name: string): string {
  const words = name
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return (words[0] as string).slice(0, 2).toUpperCase();
  return ((words[0] as string)[0]! + (words[1] as string)[0]!).toUpperCase();
}

/** Stable 32-bit FNV-1a hash, used to pick a neutral avatar colour from an id. */
export function hashString(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Brand-neutral background for white initials. Lightness is kept low enough
 * that white text stays above 4.5:1 contrast for every hue.
 */
export function monogramColor(id: string): string {
  const hash = hashString(id);
  const hue = hash % 360;
  const saturation = 35 + (hash % 20);
  return `hsl(${hue} ${saturation}% 30%)`;
}

export { TIME_ZONE };
