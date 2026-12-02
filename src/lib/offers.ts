import type { Merchant, Offer } from "@/data/types";
import { isEndingSoon, offerStatus } from "./dates";
import { offerBankIds, offerMerchantIds } from "./filter";

export interface Stats {
  activeOffers: number;
  merchants: number;
  banks: number;
  endingThisWeek: number;
}

/** Live counts for the hero: always computed from the data. */
export function computeStats(offers: readonly Offer[], merchants: readonly Merchant[], today: string): Stats {
  const active = offers.filter((o) => offerStatus(o, today) === "active");
  return {
    activeOffers: active.length,
    merchants: merchants.filter((m) => m.type !== "bank").length,
    banks: merchants.filter((m) => m.type === "bank").length,
    endingThisWeek: active.filter((o) => isEndingSoon(o, today)).length,
  };
}

/** Offers that can be used at a merchant (published by it, or bank offers that list it). */
export function offersForMerchant(offers: readonly Offer[], merchantId: string, merchantsById: ReadonlyMap<string, Merchant>): Offer[] {
  return offers.filter((o) => offerMerchantIds(o, merchantsById).includes(merchantId));
}

/** Offers that involve a bank's cards. */
export function offersForBank(offers: readonly Offer[], bankId: string, merchantsById: ReadonlyMap<string, Merchant>): Offer[] {
  return offers.filter((o) => offerBankIds(o, merchantsById).includes(bankId));
}

export interface MerchantGroup {
  merchant: Merchant | null;
  offers: Offer[];
}

/** Groups a bank's offers by the merchant where they apply (an offer can appear under several merchants). */
export function groupByMerchant(offers: readonly Offer[], merchantsById: ReadonlyMap<string, Merchant>): MerchantGroup[] {
  const groups = new Map<string, MerchantGroup>();
  const various: Offer[] = [];
  for (const offer of offers) {
    const where = offerMerchantIds(offer, merchantsById);
    if (where.length === 0) {
      various.push(offer);
      continue;
    }
    for (const id of where) {
      const merchant = merchantsById.get(id);
      if (!merchant) continue;
      const group = groups.get(id) ?? { merchant, offers: [] };
      group.offers.push(offer);
      groups.set(id, group);
    }
  }
  const sorted = [...groups.values()].sort((a, b) => (a.merchant?.name ?? "").localeCompare(b.merchant?.name ?? ""));
  if (various.length) sorted.push({ merchant: null, offers: various });
  return sorted;
}

export function uniqueCategories(offers: readonly Offer[]): string[] {
  return [...new Set(offers.map((o) => o.category))].sort();
}
