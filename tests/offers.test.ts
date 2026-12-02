import { describe, expect, it } from "vitest";
import { computeStats, groupByMerchant, offersForBank, offersForMerchant, uniqueCategories } from "@/lib/offers";
import { withBasePath } from "@/lib/withBasePath";
import { makeOffer, merchants, merchantsById } from "./fixtures";

const offers = [
  makeOffer({ id: "a", validUntil: "2026-12-05", category: "groceries" }),
  makeOffer({ id: "b", merchantId: "sampath", merchantIds: ["keells", "pizza-hut"], category: "food" }),
  makeOffer({ id: "c", merchantId: "hnb", merchantIds: [], category: "travel" }),
  makeOffer({ id: "d", validUntil: "2026-11-01" }),
  makeOffer({ id: "e", merchantId: "daraz", bankIds: ["hnb"], validFrom: "2027-01-01", validUntil: null }),
];

describe("offers helpers", () => {
  it("computeStats counts from data", () => {
    expect(computeStats(offers, merchants, "2026-12-02")).toEqual({ activeOffers: 3, merchants: 4, banks: 2, endingThisWeek: 1 });
  });
  it("offersForMerchant includes bank offers that list the merchant", () => {
    expect(offersForMerchant(offers, "keells", merchantsById).map((o) => o.id)).toEqual(["a", "b", "d"]);
  });
  it("offersForBank", () => {
    expect(offersForBank(offers, "hnb", merchantsById).map((o) => o.id)).toEqual(["c", "e"]);
  });
  it("groupByMerchant sorts by name and puts merchant-less offers last", () => {
    const groups = groupByMerchant(offersForBank(offers, "hnb", merchantsById), merchantsById);
    expect(groups.map((g) => g.merchant?.id ?? null)).toEqual(["daraz", null]);
    const sampath = groupByMerchant([offers[1]!], merchantsById);
    expect(sampath.map((g) => g.merchant?.name)).toEqual(["Keells", "Pizza Hut"]);
  });
  it("uniqueCategories", () => {
    expect(uniqueCategories(offers)).toEqual(["food", "groceries", "travel"]);
  });
});

describe("withBasePath", () => {
  it("prefixes root-relative paths", () => {
    expect(withBasePath("/sw.js", "/lanka-offers")).toBe("/lanka-offers/sw.js");
    expect(withBasePath("icons/a.png", "/lanka-offers/")).toBe("/lanka-offers/icons/a.png");
    expect(withBasePath("/sw.js", "")).toBe("/sw.js");
    expect(withBasePath("/sw.js", "/")).toBe("/sw.js");
    expect(withBasePath("/sw.js")).toBe("/sw.js");
  });
  it("leaves absolute URLs alone", () => {
    expect(withBasePath("https://example.lk/x", "/base")).toBe("https://example.lk/x");
    expect(withBasePath("//cdn.example/x", "/base")).toBe("//cdn.example/x");
  });
});
