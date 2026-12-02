import { describe, expect, it } from "vitest";
import { sortOffers } from "@/lib/sort";
import { makeOffer } from "./fixtures";

const TODAY = "2026-12-02";
const offers = [
  makeOffer({ id: "a", title: "Banana deal", validUntil: "2026-12-20", discountPercent: 10, lastVerified: "2026-11-20" }),
  makeOffer({ id: "b", title: "apple deal", validUntil: null, discountPercent: 40, lastVerified: "2026-12-01" }),
  makeOffer({ id: "c", title: "Cherry deal", validUntil: "2026-12-05", kind: "flat", discountPercent: undefined, discountAmountLKR: 500, lastVerified: "2026-11-25" }),
  makeOffer({ id: "d", title: "date deal", validUntil: "2026-11-30", discountPercent: 50, lastVerified: "2026-11-30" }),
  makeOffer({ id: "e", title: "Elder deal", validUntil: null, discountPercent: 40, lastVerified: "2026-12-01" }),
];
const order = (key: Parameters<typeof sortOffers>[1]) => sortOffers(offers, key, TODAY).map((o) => o.id);

describe("sortOffers", () => {
  it("ending soonest: dated first, null end dates after, expired last", () => {
    expect(order("ending")).toEqual(["c", "a", "b", "e", "d"]);
  });
  it("highest % off: offers without a percentage go last", () => {
    expect(order("discount")).toEqual(["d", "b", "e", "a", "c"]);
  });
  it("newest verified", () => {
    expect(order("verified")).toEqual(["b", "e", "d", "c", "a"]);
  });
  it("A–Z is case-insensitive", () => {
    expect(order("az")).toEqual(["b", "a", "c", "d", "e"]);
  });
  it("does not mutate the input", () => {
    const before = offers.map((o) => o.id);
    sortOffers(offers, "az", TODAY);
    expect(offers.map((o) => o.id)).toEqual(before);
  });
  it("orders several expired offers by most recently ended", () => {
    const expired = [
      makeOffer({ id: "x", validUntil: "2026-11-01" }),
      makeOffer({ id: "y", validUntil: "2026-11-20" }),
    ];
    expect(sortOffers(expired, "ending", TODAY).map((o) => o.id)).toEqual(["y", "x"]);
  });
});
