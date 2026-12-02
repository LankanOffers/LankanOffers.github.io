import { describe, expect, it } from "vitest";
import {
  countActiveFilters,
  DEFAULT_FILTERS,
  filterOffers,
  isCardOffer,
  isDefaultState,
  matchesFilters,
  normalizeText,
  offerBankIds,
  offerMerchantIds,
  offerTypes,
  type FilterContext,
  type FilterState,
} from "@/lib/filter";
import { makeOffer, merchantsById } from "./fixtures";

const TODAY = "2026-12-02"; // Wednesday
const ctx: FilterContext = { merchantsById, today: TODAY, myCards: [] };
const state = (patch: Partial<FilterState> = {}): FilterState => ({ ...DEFAULT_FILTERS, ...patch });
const ids = (patch: Partial<FilterState>, c: FilterContext = ctx) => filterOffers(offers, state(patch), c).map((o) => o.id);

const offers = [
  makeOffer({ id: "keells-plain", title: "Fresh vegetables deal", category: "groceries", channel: ["in_store"] }),
  makeOffer({ id: "keells-sampath", bankIds: ["sampath"], days: ["sat", "sun"], kind: "percent", discountPercent: 15 }),
  makeOffer({ id: "daraz-emi", merchantId: "daraz", kind: "emi", emiMonths: 12, discountPercent: undefined, category: "electronics", channel: ["online", "app"], bankIds: ["hnb"] }),
  makeOffer({ id: "pizza-bogo", merchantId: "pizza-hut", kind: "bogo", discountPercent: undefined, category: "food", channel: ["app"], days: ["wed"] }),
  makeOffer({ id: "sampath-card", merchantId: "sampath", merchantIds: ["pizza-hut", "keells"], category: "food" }),
  makeOffer({ id: "expired", validFrom: "2026-11-01", validUntil: "2026-11-30" }),
  makeOffer({ id: "upcoming", validFrom: "2027-04-01", validUntil: "2027-04-20" }),
  makeOffer({ id: "ends-soon", validUntil: "2026-12-06" }),
  makeOffer({ id: "cafe", merchantId: "cafe-elan", title: "Crème brûlée Friday", category: "food" }),
];

describe("helpers", () => {
  it("normalizeText strips diacritics and case", () => {
    expect(normalizeText("  Crème   BRÛLÉE ")).toBe("creme brulee");
    expect(normalizeText("People's")).toBe("peoples");
  });
  it("offerBankIds includes the publishing bank", () => {
    expect(offerBankIds(offers[4]!, merchantsById)).toEqual(["sampath"]);
    expect(offerBankIds(offers[1]!, merchantsById)).toEqual(["sampath"]);
    expect(offerBankIds(offers[0]!, merchantsById)).toEqual([]);
    expect(isCardOffer(offers[0]!, merchantsById)).toBe(false);
    expect(isCardOffer(offers[4]!, merchantsById)).toBe(true);
  });
  it("offerMerchantIds excludes the bank publisher", () => {
    expect(offerMerchantIds(offers[4]!, merchantsById).sort()).toEqual(["keells", "pizza-hut"]);
    expect(offerMerchantIds(offers[0]!, merchantsById)).toEqual(["keells"]);
  });
  it("offerTypes covers publisher, linked merchants and banks", () => {
    expect([...offerTypes(offers[4]!, merchantsById)].sort()).toEqual(["bank", "food", "supermarket"]);
    expect([...offerTypes(offers[1]!, merchantsById)].sort()).toEqual(["bank", "supermarket"]);
  });
  it("countActiveFilters and isDefaultState", () => {
    expect(countActiveFilters(DEFAULT_FILTERS)).toBe(0);
    expect(isDefaultState(DEFAULT_FILTERS)).toBe(true);
    expect(isDefaultState(state({ q: "x" }))).toBe(false);
    expect(isDefaultState(state({ sort: "az" }))).toBe(false);
    expect(
      countActiveFilters(
        state({ type: "food", merchants: ["a", "b"], banks: ["c"], categories: ["d"], kinds: ["emi"], channels: ["app"], validToday: true, endingSoon: true, showExpired: true, myCards: true }),
      ),
    ).toBe(11);
  });
});

describe("filterOffers: individual filters", () => {
  it("hides expired by default, shows them with showExpired", () => {
    expect(ids({})).not.toContain("expired");
    expect(ids({ showExpired: true })).toContain("expired");
    expect(ids({})).toContain("upcoming");
  });

  it("type", () => {
    expect(ids({ type: "retail" })).toEqual(["daraz-emi"]);
    expect(ids({ type: "bank" }).sort()).toEqual(["daraz-emi", "keells-sampath", "sampath-card"]);
    expect(ids({ type: "food" }).sort()).toEqual(["cafe", "pizza-bogo", "sampath-card"]);
  });

  it("merchant matches publisher and linked merchants", () => {
    expect(ids({ merchants: ["pizza-hut"] }).sort()).toEqual(["pizza-bogo", "sampath-card"]);
  });

  it("bank matches bankIds and bank publishers", () => {
    expect(ids({ banks: ["sampath"] }).sort()).toEqual(["keells-sampath", "sampath-card"]);
    expect(ids({ banks: ["hnb"] })).toEqual(["daraz-emi"]);
    expect(ids({ banks: ["sampath", "hnb"] }).sort()).toEqual(["daraz-emi", "keells-sampath", "sampath-card"]);
  });

  it("my cards hides offers needing other banks but keeps open offers", () => {
    const mine = ids({ myCards: true }, { ...ctx, myCards: ["hnb"] });
    expect(mine).toContain("daraz-emi");
    expect(mine).toContain("keells-plain");
    expect(mine).not.toContain("keells-sampath");
    expect(mine).not.toContain("sampath-card");
  });

  it("my cards has no effect until cards are chosen", () => {
    expect(ids({ myCards: true })).toEqual(ids({}));
  });

  it("category, kind and channel", () => {
    expect(ids({ categories: ["electronics"] })).toEqual(["daraz-emi"]);
    expect(ids({ kinds: ["bogo", "emi"] }).sort()).toEqual(["daraz-emi", "pizza-bogo"]);
    expect(ids({ channels: ["app"] }).sort()).toEqual(["daraz-emi", "pizza-bogo"]);
  });

  it("search is case- and diacritic-insensitive across title, merchant, bank and category", () => {
    expect(ids({ q: "creme BRULEE" })).toEqual(["cafe"]);
    expect(ids({ q: "café élan" })).toEqual(["cafe"]);
    expect(ids({ q: "sampath" }).sort()).toEqual(["keells-sampath", "sampath-card"]);
    expect(ids({ q: "electronics" })).toEqual(["daraz-emi"]);
    expect(ids({ q: "pizza hut" }).sort()).toEqual(["pizza-bogo", "sampath-card"]);
    expect(ids({ q: "   " }).length).toBe(ids({}).length);
  });

  it("ending soon (≤ 7 days)", () => {
    expect(ids({ endingSoon: true })).toEqual(["ends-soon"]);
  });
});

describe("valid today (Asia/Colombo)", () => {
  it("respects days-of-week: Wednesday 2026-12-02", () => {
    const result = ids({ validToday: true });
    expect(result).toContain("pizza-bogo"); // Wednesdays only
    expect(result).not.toContain("keells-sampath"); // weekends only
    expect(result).not.toContain("upcoming");
    expect(result).not.toContain("expired");
  });

  it("weekend offers are valid on Saturday", () => {
    const sat = ids({ validToday: true }, { ...ctx, today: "2026-12-05" });
    expect(sat).toContain("keells-sampath");
    expect(sat).not.toContain("pizza-bogo");
  });

  it("date boundaries are inclusive and use the Colombo calendar day", () => {
    const last = makeOffer({ id: "last-day", validFrom: "2026-12-01", validUntil: "2026-12-02" });
    expect(matchesFilters(last, state({ validToday: true }), ctx)).toBe(true);
    expect(matchesFilters(last, state({ validToday: true }), { ...ctx, today: "2026-12-03" })).toBe(false);
    const first = makeOffer({ id: "first-day", validFrom: "2026-12-03", validUntil: null });
    expect(matchesFilters(first, state({ validToday: true }), ctx)).toBe(false);
    expect(matchesFilters(first, state({ validToday: true }), { ...ctx, today: "2026-12-03" })).toBe(true);
  });
});

describe("combined filters", () => {
  it("ANDs filters together", () => {
    expect(ids({ type: "food", banks: ["sampath"] })).toEqual(["sampath-card"]);
    expect(ids({ type: "food", banks: ["sampath"], q: "nothing-matches" })).toEqual([]);
    expect(ids({ categories: ["groceries"], validToday: true, banks: ["sampath"] })).toEqual([]);
    expect(ids({ categories: ["groceries"], channels: ["in_store"], endingSoon: true })).toEqual(["ends-soon"]);
  });
});
