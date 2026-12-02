import type { Offer, OfferUrl, SourceStatus } from "@/data/types";
import { offerStatus } from "./dates";

/** A page shown on the Offer sources page (listed in offer-urls.json or found automatically). */
export interface SourceRow {
  url: string;
  merchantId: string;
  label?: string;
  notes?: string;
  enabled: boolean;
  status?: SourceStatus;
}

/** "https://www.sampath.lk/card-offers/" → "sampath.lk/card-offers" */
export function shortUrl(url: string): string {
  try {
    const u = new URL(url);
    const path = `${u.pathname}${u.search}`.replace(/\/$/, "");
    return `${u.hostname.replace(/^www\./, "")}${path}`;
  } catch {
    return url;
  }
}

export function rowsFromListed(listed: readonly OfferUrl[], status: Record<string, SourceStatus>): SourceRow[] {
  return listed.map((entry) => ({ ...entry, status: status[entry.url] }));
}

export function rowsFromDiscovered(status: Record<string, SourceStatus>, merchantId?: string): SourceRow[] {
  return Object.entries(status)
    .filter(([, s]) => s.origin === "discovered" && (!merchantId || s.merchantId === merchantId))
    .map(([url, s]) => ({ url, merchantId: s.merchantId, enabled: true, status: s }));
}

/** Listed pages for a merchant, then automatically found ones not already listed. */
export function rowsForMerchant(merchantId: string, listed: readonly OfferUrl[], status: Record<string, SourceStatus>): SourceRow[] {
  const mine = rowsFromListed(listed.filter((u) => u.merchantId === merchantId), status);
  return [...mine, ...rowsFromDiscovered(status, merchantId).filter((r) => !mine.some((l) => l.url === r.url))];
}

/** Current (not expired) offers that came from this page. */
export function offersFromRow(row: Pick<SourceRow, "url" | "status">, offers: readonly Offer[], today: string): Offer[] {
  const urls = new Set([row.url, row.status?.finalUrl].filter(Boolean));
  return offers.filter((o) => urls.has(o.sourceUrl) && offerStatus(o, today) !== "expired");
}

export function isWorking(row: SourceRow): boolean {
  return row.enabled && (row.status?.result === "ok" || row.status?.result === "unchanged");
}
