import { describe, expect, it } from "vitest";
import merchantsJson from "@/data/merchants.json";
import type { Merchant, Offer } from "@/data/types";
import { validateData } from "@/data/validate";
import { exampleFixtureAdapter } from "../scripts/refresh/adapters/example-fixture";
import { refreshOfficialPages } from "../scripts/refresh/adapters/official-pages";
import { discoverPromoPages, isSameSite } from "../scripts/refresh/discover";
import { acceptExtracted, matchMerchantId, type ExtractedOffer, type Extractor } from "../scripts/refresh/extract";
import { decodeEntities, extractLinks, htmlToText, normalizeForMatch } from "../scripts/refresh/html";
import { parseDisallows } from "../scripts/refresh/http";
import { applyResults, mergeOffers } from "../scripts/refresh/run";
import { emptyState } from "../scripts/refresh/state";
import { makeOffer } from "./fixtures";

const merchants = validateData(merchantsJson, []).merchants;
const keells = merchants.find((m) => m.id === "keells") as Merchant;
const sampath = merchants.find((m) => m.id === "sampath") as Merchant;
const TODAY = "2026-12-02";

describe("html helpers", () => {
  it("htmlToText drops scripts and styles and keeps blocks on lines", () => {
    const html = `<html><head><title>x</title><style>.a{}</style></head><body><script>alert(1)</script>
      <h1>Card&nbsp;Offers</h1><p>20% off at <b>Keells</b> &amp; more</p><!-- hidden --><li>Valid till 31/12/2026</li></body></html>`;
    expect(htmlToText(html)).toBe("Card Offers\n20% off at Keells & more\nValid till 31/12/2026");
  });
  it("decodeEntities handles numeric and named entities", () => {
    expect(decodeEntities("Rs&#46; 1&#x2C;000 &rsquo;&unknown;")).toBe("Rs. 1,000 ’&unknown;");
  });
  it("extractLinks resolves relative URLs and skips non-web links", () => {
    const links = extractLinks(
      `<a href="/promotions">Promotions</a><a href='mailto:x@y.lk'>Mail</a><a href=#top>Top</a><a href="https://other.lk/deals#x">Deals</a>`,
      "https://www.example.lk/",
    );
    expect(links).toEqual([
      { url: "https://www.example.lk/promotions", text: "Promotions" },
      { url: "https://other.lk/deals", text: "Deals" },
    ]);
  });
  it("normalizeForMatch", () => {
    expect(normalizeForMatch("  Get 20%\n OFF – “today”  ")).toBe('get 20% off - "today"');
  });
});

describe("discovery", () => {
  const home = "https://www.sampath.lk/";
  it("keeps same-site offer pages, best first, and drops login/pdf links", () => {
    const links = [
      { url: "https://www.sampath.lk/card-offers", text: "Card Offers" },
      { url: "https://www.sampath.lk/promotions?page=2", text: "Promotions" },
      { url: "https://www.sampath.lk/login", text: "Login to offers" },
      { url: "https://www.sampath.lk/offers.pdf", text: "Offers PDF" },
      { url: "https://www.sampath.lk/about", text: "About us" },
      { url: "https://evil.example/offers", text: "Offers" },
      { url: "https://cards.sampath.lk/deals", text: "Deals" },
    ];
    expect(discoverPromoPages(links, home, 3)).toEqual([
      "https://www.sampath.lk/card-offers",
      "https://www.sampath.lk/promotions",
      "https://cards.sampath.lk/deals",
    ]);
  });
  it("isSameSite", () => {
    expect(isSameSite("https://sampath.lk/x", home)).toBe(true);
    expect(isSameSite("https://notsampath.lk/x", home)).toBe(false);
    expect(isSameSite("not a url", home)).toBe(false);
  });
});

describe("robots.txt", () => {
  it("parses disallow rules for * and our bot", () => {
    const robots = "User-agent: Googlebot\nDisallow: /only-google\n\nUser-agent: *\nDisallow: /checkout\nAllow: /promotions\n\nUser-agent: LankaOffersBot\nDisallow: /api # c\n";
    expect(parseDisallows(robots)).toEqual(["/checkout", "/api"]);
  });
});

const PAGE_TEXT = `Weekend Grocery Offer
Enjoy 15% off on your total bill with Sampath Bank Credit Cards every Saturday and Sunday. Maximum discount Rs. 2,500. Valid until 31st January 2027.
Christmas Hampers
Hampers from Rs. 4,990`;

function extracted(overrides: Partial<ExtractedOffer> = {}): ExtractedOffer {
  return {
    title: "15% off weekend groceries with Sampath credit cards",
    description: "15% off the total bill with Sampath Bank credit cards on Saturdays and Sundays.",
    kind: "percent",
    discountPercent: 15,
    discountAmountLKR: null,
    emiMonths: null,
    minSpendLKR: null,
    maxDiscountLKR: 2500,
    banks: ["Sampath Bank"],
    merchants: [],
    cardTypes: ["credit"],
    days: ["sat", "sun"],
    channel: ["in_store"],
    category: "Groceries",
    validFrom: null,
    validUntil: "2027-01-31",
    terms: "Maximum discount Rs. 2,500.",
    evidence: "Enjoy 15% off on your total bill with Sampath Bank Credit Cards every Saturday and Sunday.",
    ...overrides,
  };
}

const ctx = { merchant: keells, merchants, pageUrl: "https://www.keellssuper.com/promotions", pageText: PAGE_TEXT, today: TODAY };

describe("acceptExtracted", () => {
  it("maps a verified offer into the app schema", () => {
    const { offer } = acceptExtracted(extracted(), ctx);
    expect(offer).not.toBeNull();
    expect(offer).toMatchObject({
      merchantId: "keells",
      kind: "percent",
      discountPercent: 15,
      maxDiscountLKR: 2500,
      bankIds: ["sampath"],
      days: ["sat", "sun"],
      category: "groceries",
      validUntil: "2027-01-31",
      sourceUrl: ctx.pageUrl,
      lastVerified: TODAY,
      isSample: false,
    });
    expect(offer!.id).toMatch(/^auto-keells-[0-9a-f]{10}$/);
    expect(() => validateData(merchantsJson, [offer])).not.toThrow();
  });

  it("rejects invented evidence and numbers that are not in the quote", () => {
    expect(acceptExtracted(extracted({ evidence: "Enjoy 50% off everything this weekend only!" }), ctx).reason).toBe("evidence not found on page");
    expect(acceptExtracted(extracted({ discountPercent: 25 }), ctx).reason).toBe("percentage not in evidence");
    expect(acceptExtracted(extracted({ kind: "flat", discountAmountLKR: 999 }), ctx).reason).toBe("amount not in evidence");
    expect(acceptExtracted(extracted({ evidence: "15%" }), ctx).reason).toBe("evidence too short");
  });

  it("rejects expired and reversed dates, ignores invalid dates", () => {
    expect(acceptExtracted(extracted({ validUntil: "2026-11-30" }), ctx).reason).toBe("already expired");
    expect(acceptExtracted(extracted({ validFrom: "2027-02-01" }), ctx).reason).toBe("end date before start date");
    expect(acceptExtracted(extracted({ validUntil: "31/01/2027" }), ctx).offer?.validUntil).toBeNull();
  });

  it("downgrades kinds that lack their value", () => {
    expect(acceptExtracted(extracted({ kind: "emi", emiMonths: null }), ctx).offer?.kind).toBe("other");
    expect(acceptExtracted(extracted({ kind: "percent", discountPercent: null }), ctx).offer?.kind).toBe("other");
  });

  it("links bank promotions to the merchants they name", () => {
    const { offer } = acceptExtracted(extracted({ banks: [], merchants: ["Keells Super", "Unknown Cafe"] }), { ...ctx, merchant: sampath });
    expect(offer?.bankIds).toEqual(["sampath"]);
    expect(offer?.merchantIds).toEqual(["keells"]);
  });

  it("matchMerchantId understands aliases", () => {
    expect(matchMerchantId("Nations Trust Bank American Express", merchants, "bank")).toBe("ntb");
    expect(matchMerchantId("ComBank", merchants, "bank")).toBe("combank");
    expect(matchMerchantId("People's Bank", merchants, "bank")).toBe("peoples-bank");
    expect(matchMerchantId("Food City", merchants, "shop")).toBe("cargills-food-city");
    expect(matchMerchantId("Sampath", merchants, "shop")).toBeNull();
    expect(matchMerchantId("  ", merchants, "bank")).toBeNull();
  });
});

describe("refreshOfficialPages (fake website + fake extractor)", () => {
  const site: Record<string, string> = {
    "https://www.keellssuper.com": `<a href="/promotions">Promotions</a><a href="/login">Login</a>`,
    "https://www.keellssuper.com/promotions": `<main><h1>Promotions</h1><p>${PAGE_TEXT.replace(/\n/g, "</p><p>")}</p></main>`,
  };
  const fetchPage = async (url: string) => {
    const key = url.replace(/\/$/, "");
    const body = site[key];
    if (!body) throw new Error("404");
    return { url: key, contentType: "text/html", body };
  };
  let calls = 0;
  const extractor: Extractor = async () => {
    calls++;
    return [extracted(), extracted({ title: "Fake", evidence: "Totally invented offer text here" })];
  };
  const run = (state = emptyState()) =>
    refreshOfficialPages(
      { merchants: [keells], existing: [], state, today: TODAY, log: () => {} },
      { fetchPage, extractor, sources: { maxPagesPerSource: 3, disabled: [], extraPages: {} } },
    );

  it("extracts verified offers, rejects the invented one, and skips unchanged pages next time", async () => {
    const state = emptyState();
    const first = await run(state);
    expect(first.offers).toHaveLength(1);
    expect(calls).toBe(1);
    expect(Object.keys(state.pages)).toEqual(["https://www.keellssuper.com/promotions"]);
    const second = await run(state);
    expect(second.offers).toHaveLength(0);
    expect(calls).toBe(1);
    const old = makeOffer({ id: "auto-keells-old", sourceUrl: "https://www.keellssuper.com/promotions" });
    expect(first.replaces?.(old)).toBe(true);
    expect(second.replaces?.(old)).toBe(false);
    expect(first.replaces?.(makeOffer({ id: "manual" }))).toBe(false);
  });

  it("drops auto offers from pages that are no longer linked", async () => {
    const result = await run();
    expect(result.replaces?.(makeOffer({ id: "auto-keells-gone", sourceUrl: "https://www.keellssuper.com/old-deals" }))).toBe(true);
  });

  it("respects disabled sources", async () => {
    const result = await refreshOfficialPages(
      { merchants: [keells], existing: [], state: emptyState(), today: TODAY, log: () => {} },
      { fetchPage, extractor, sources: { maxPagesPerSource: 3, disabled: ["keells"], extraPages: {} } },
    );
    expect(result.offers).toEqual([]);
  });
});

describe("applyResults", () => {
  const auto = (id: string, extra: Partial<Offer> = {}) => makeOffer({ id: `auto-keells-${id}`, isSample: false, ...extra });

  it("replaces, retires samples for publishers with real offers, and prunes old auto offers", () => {
    const existing = [
      makeOffer({ id: "keells-sample", isSample: true }),
      makeOffer({ id: "daraz-sample", merchantId: "daraz", isSample: true }),
      auto("stale"),
      auto("long-gone", { validUntil: "2026-11-01" }),
      makeOffer({ id: "manual-expired", isSample: false, validUntil: "2026-01-01" }),
    ];
    const outcome = applyResults(existing, [{ offers: [auto("new")], replaces: (o) => o.id === "auto-keells-stale" }], TODAY);
    const ids = outcome.offers.map((o) => o.id).sort();
    expect(ids).toEqual(["auto-keells-new", "daraz-sample", "manual-expired"]);
    expect(outcome).toMatchObject({ added: 1, removed: 1, samplesRemoved: 1, pruned: 1 });
    expect(outcome.blocked).toBeUndefined();
  });

  it("blocks writes when most live auto offers vanish at once", () => {
    const existing = Array.from({ length: 12 }, (_, i) => auto(String(i)));
    const outcome = applyResults(existing, [{ offers: [], replaces: (o) => o.id !== "auto-keells-0" }], TODAY);
    expect(outcome.blocked).toContain("11 of 12");
  });

  it("mergeOffers upserts by id", () => {
    const a = makeOffer({ id: "a" });
    const b = makeOffer({ id: "b" });
    const { merged, added, updated } = mergeOffers([a, b], [{ ...b, title: "New" }, makeOffer({ id: "c" })]);
    expect(merged.map((o) => o.id)).toEqual(["a", "b", "c"]);
    expect({ added, updated }).toEqual({ added: 1, updated: 1 });
  });
});

describe("example fixture adapter", () => {
  it("produces offers that pass validation and stays disabled", async () => {
    const { offers } = await exampleFixtureAdapter.fetchOffers({ merchants, existing: [], state: emptyState(), today: TODAY, log: () => {} });
    expect(offers.length).toBeGreaterThan(0);
    expect(() => validateData(merchantsJson, offers)).not.toThrow();
    expect(exampleFixtureAdapter.enabled).toBe(false);
  });
});
