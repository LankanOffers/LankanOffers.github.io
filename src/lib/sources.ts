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
  /** Offer pages found on this listing page (their offers count towards it). */
  children?: string[];
}

function childrenOf(url: string, status: Record<string, SourceStatus>): string[] {
  const finalUrl = status[url]?.finalUrl;
  return Object.entries(status)
    .filter(([, s]) => s.via !== undefined && (s.via === url || s.via === finalUrl))
    .map(([child]) => child);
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
  return listed.map((entry) => ({ ...entry, status: status[entry.url], children: childrenOf(entry.url, status) }));
}

export function rowsFromDiscovered(status: Record<string, SourceStatus>, merchantId?: string): SourceRow[] {
  return Object.entries(status)
    .filter(([, s]) => s.origin === "discovered" && !s.via && (!merchantId || s.merchantId === merchantId))
    .map(([url, s]) => ({ url, merchantId: s.merchantId, enabled: true, status: s, children: childrenOf(url, status) }));
}

/** Listed pages for a merchant, then automatically found ones not already listed. */
export function rowsForMerchant(merchantId: string, listed: readonly OfferUrl[], status: Record<string, SourceStatus>): SourceRow[] {
  const mine = rowsFromListed(listed.filter((u) => u.merchantId === merchantId), status);
  return [...mine, ...rowsFromDiscovered(status, merchantId).filter((r) => !mine.some((l) => l.url === r.url))];
}

/** Current (not expired) offers that came from this page. */
export function offersFromRow(row: Pick<SourceRow, "url" | "status" | "children">, offers: readonly Offer[], today: string): Offer[] {
  const urls = new Set([row.url, row.status?.finalUrl, ...(row.children ?? [])].filter(Boolean));
  return offers.filter((o) => urls.has(o.sourceUrl) && offerStatus(o, today) !== "expired");
}

export function isWorking(row: SourceRow): boolean {
  return row.enabled && (row.status?.result === "ok" || row.status?.result === "unchanged");
}
