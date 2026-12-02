import type { Merchant, Offer } from "@/data/types";
import { indexMerchants } from "@/lib/filter";

export const merchants: Merchant[] = [
  { id: "keells", name: "Keells", type: "supermarket", website: "https://www.keellssuper.com", categories: ["groceries"] },
  { id: "daraz", name: "Daraz", type: "retail", website: "https://www.daraz.lk", categories: ["electronics"] },
  { id: "pizza-hut", name: "Pizza Hut", type: "food", website: "https://www.pizzahut.lk", categories: ["food"] },
  { id: "cafe-elan", name: "Café Élan", type: "food", website: "https://example.lk", categories: ["food"] },
  { id: "sampath", name: "Sampath Bank", type: "bank", website: "https://www.sampath.lk", categories: ["cards"] },
  { id: "hnb", name: "HNB", type: "bank", website: "https://www.hnb.lk", categories: ["cards"] },
];

export const merchantsById = indexMerchants(merchants);

export function makeOffer(overrides: Partial<Offer> & { id: string }): Offer {
  return {
    merchantId: "keells",
    title: `Offer ${overrides.id}`,
    description: "Example description",
    kind: "percent",
    discountPercent: 10,
    bankIds: [],
    merchantIds: [],
    channel: ["in_store"],
    category: "groceries",
    validFrom: "2026-11-01",
    validUntil: "2026-12-31",
    sourceUrl: "https://www.keellssuper.com",
    lastVerified: "2026-11-28",
    isSample: true,
    ...overrides,
  };
}
