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
    expect(htmlToText(html)).toBe("## Card Offers\n20% off at Keells & more\nValid till 31/12/2026");
    expect(htmlToText("<h2> </h2><p>x</p>")).toBe("x");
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
      { fetchPage, ai: { name: "claude", extract: extractor, budget: 10 }, sources: { maxPagesPerSource: 3, disabled: [] } },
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
    expect(second.confirms?.(old)).toBe(true);
  });

  it("drops auto offers from pages that are no longer linked", async () => {
    const result = await run();
    expect(result.replaces?.(makeOffer({ id: "auto-keells-gone", sourceUrl: "https://www.keellssuper.com/old-deals" }))).toBe(true);
  });

  it("respects disabled sources", async () => {
    const result = await refreshOfficialPages(
      { merchants: [keells], existing: [], state: emptyState(), today: TODAY, log: () => {} },
      { fetchPage, ai: { name: "claude", extract: extractor, budget: 10 }, sources: { maxPagesPerSource: 3, disabled: ["keells"] } },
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

// ---------------------------------------------------------------------------
// Free extraction: built-in rules and GitHub Models
// ---------------------------------------------------------------------------
import { chooseAiExtractor } from "../scripts/refresh/adapters/official-pages";
import { parseModelJson } from "../scripts/refresh/extract";
import { createGitHubModelsExtractor, GITHUB_MODELS_ENDPOINT } from "../scripts/refresh/github-models";
import { extractWithRules, findDates } from "../scripts/refresh/rules";

const BANK_PAGE = `Card Promotions
Weekend Grocery Savings
Enjoy 15% off at Keells Super with Sampath Bank Credit Cards every Saturday and Sunday. Minimum spend Rs. 5,000. Maximum discount Rs. 2,500.
Valid till 31/01/2027
Electronics Instalment Plans
0% interest instalment plans up to 24 months at Singer showrooms with Sampath Credit Cards
Offer valid from 01st December 2026 to 28th February 2027
Pizza Hut Tuesday Deal
Buy 1 Get 1 free on large pizzas with Sampath Debit Cards on Tuesdays
Christmas Gift Voucher Savings
Get LKR 1,000 off gift vouchers above LKR 10,000 online
Old Offer
20% off with Sampath cards, valid until 30/11/2026
Contact us`;

describe("findDates", () => {
  it("reads Sri Lankan date styles day-first", () => {
    expect(findDates("Valid till 31/01/2027", TODAY)).toEqual(["2027-01-31"]);
    expect(findDates("from 01st December 2026 to 28th February 2027", TODAY)).toEqual(["2026-12-01", "2027-02-28"]);
    expect(findDates("ends December 24, 2026 and 5.1.27", TODAY)).toEqual(["2026-12-24", "2027-01-05"]);
    expect(findDates("until 15 January", TODAY)).toEqual(["2027-01-15"]);
    expect(findDates("until 20 December", TODAY)).toEqual(["2026-12-20"]);
    expect(findDates("31/02/2027 is not a date", TODAY)).toEqual([]);
  });
});

describe("rule-based extraction (free, no AI)", () => {
  const input = { merchant: sampath, url: "https://www.sampath.lk/card-offers", text: BANK_PAGE, today: TODAY };
  const raw = extractWithRules(input, merchants);
  const accepted = raw.map((r) => acceptExtracted(r, { merchant: sampath, merchants, pageUrl: input.url, pageText: BANK_PAGE, today: TODAY }));
  const offers = accepted.flatMap((a) => (a.offer ? [a.offer] : []));
  const byKind = (kind: string) => offers.find((o) => o.kind === kind);

  it("finds percentage, EMI, BOGO and flat offers with their details", () => {
    expect(byKind("percent")).toMatchObject({
      title: "Weekend Grocery Savings – 15% off",
      discountPercent: 15,
      minSpendLKR: 5000,
      maxDiscountLKR: 2500,
      merchantIds: ["keells"],
      bankIds: ["sampath"],
      cardTypes: ["credit"],
      days: ["sat", "sun"],
      category: "groceries",
      validUntil: "2027-01-31",
    });
    expect(byKind("emi")).toMatchObject({ emiMonths: 24, merchantIds: ["singer"], validFrom: "2026-12-01", validUntil: "2027-02-28" });
    expect(byKind("bogo")).toMatchObject({ merchantIds: ["pizza-hut"], days: ["tue"], cardTypes: ["debit"] });
    expect(byKind("flat")).toMatchObject({ discountAmountLKR: 1000, channel: ["online"] });
  });

  it("drops expired offers and passes the same verification as AI output", () => {
    expect(offers.some((o) => o.title === "Old Offer")).toBe(false);
    expect(accepted.find((a) => !a.offer)?.reason).toBe("already expired");
    expect(() => validateData(merchantsJson, offers)).not.toThrow();
  });

  it("ignores prices that aren't discounts", () => {
    expect(extractWithRules({ ...input, text: "Christmas Hampers\nHampers from Rs. 4,990\nDelivery islandwide" }, merchants)).toEqual([]);
  });
});

describe("parseModelJson", () => {
  it("accepts fenced JSON, fills defaults and drops unknown enum values", () => {
    const parsed = parseModelJson('```json\n{"offers":[{"title":"T","kind":"mega","days":["sat","someday"],"channel":["online"],"evidence":"x"}]}\n```');
    expect(parsed[0]).toMatchObject({ title: "T", kind: "other", days: ["sat"], channel: ["online"], banks: [], validUntil: null });
    expect(parseModelJson('[{"title":"A"}]')).toHaveLength(1);
    expect(() => parseModelJson('{"nope":1}')).toThrow("no offers list");
  });
});

describe("GitHub Models extractor", () => {
  const page = { merchant: keells, url: "https://www.keellssuper.com/promotions", text: PAGE_TEXT, today: TODAY };

  it("calls the GitHub Models endpoint with the workflow token and parses the answer", async () => {
    let request: { url: string; init: RequestInit } | undefined;
    const fakeFetch = (async (url: string, init: RequestInit) => {
      request = { url, init };
      return new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ offers: [extracted()] }) } }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const result = await createGitHubModelsExtractor({ token: "ghs_test", fetchImpl: fakeFetch })(page);
    expect(result).toHaveLength(1);
    expect(request?.url).toBe(GITHUB_MODELS_ENDPOINT);
    expect((request?.init.headers as Record<string, string>).Authorization).toBe("Bearer ghs_test");
    expect(JSON.parse(String(request?.init.body)).model).toBe("openai/gpt-4.1-mini");
  });

  it("falls back to the built-in rules when the free quota is used up", async () => {
    const limited = (async () => new Response("rate limit", { status: 429 })) as unknown as typeof fetch;
    const ai = { name: "github-models" as const, extract: createGitHubModelsExtractor({ token: "t", fetchImpl: limited }), budget: 5 };
    const site: Record<string, string> = {
      "https://www.sampath.lk": `<a href="/card-offers">Card Offers</a>`,
      "https://www.sampath.lk/card-offers": `<div>${BANK_PAGE.replace(/\n/g, "</div><div>")}</div>`,
    };
    const fetchPage = async (url: string) => ({ url: url.replace(/\/$/, ""), contentType: "text/html", body: site[url.replace(/\/$/, "")] ?? "" });
    const lines: string[] = [];
    const state = emptyState();
    const result = await refreshOfficialPages(
      { merchants: [sampath], existing: [], state, today: TODAY, log: (l) => lines.push(l) },
      { ai, fetchPage, sources: { maxPagesPerSource: 3, disabled: [] } },
    );
    // Only Sampath is in this run's merchant list, so the Singer instalment offer has no named partner.
    expect(result.offers.length).toBeGreaterThanOrEqual(3);
    expect(lines.some((l) => l.includes("github-models failed") && l.includes("429"))).toBe(true);
    expect(state.pages["https://www.sampath.lk/card-offers"]?.extractor).toBe(RULES_ID);

    // Next run with a working AI: the page is upgraded even though its text is unchanged.
    let aiCalls = 0;
    const working = { name: "github-models" as const, extract: async () => (aiCalls++, []), budget: 5 };
    await refreshOfficialPages(
      { merchants: [sampath], existing: [], state, today: TODAY, log: () => {} },
      { ai: working, fetchPage, sources: { maxPagesPerSource: 3, disabled: [] } },
    );
    expect(aiCalls).toBe(1);
    expect(state.pages["https://www.sampath.lk/card-offers"]?.extractor).toBe("github-models");
  });
});

describe("chooseAiExtractor", () => {
  it("prefers Claude with a key, GitHub Models inside Actions, otherwise rules", () => {
    expect(chooseAiExtractor({ ANTHROPIC_API_KEY: "k" })?.name).toBe("claude");
    expect(chooseAiExtractor({ GITHUB_ACTIONS: "true", GITHUB_TOKEN: "t" })).toMatchObject({ name: "github-models", budget: 12 });
    expect(chooseAiExtractor({ GITHUB_ACTIONS: "true", GITHUB_TOKEN: "t", REFRESH_EXTRACTOR: "rules" })).toBeNull();
    expect(chooseAiExtractor({ GITHUB_ACTIONS: "true", GITHUB_TOKEN: "t", REFRESH_MAX_MODEL_CALLS: "5" })?.budget).toBe(5);
    expect(chooseAiExtractor({})).toBeNull();
  });
});

describe("confirming unchanged pages", () => {
  it("updates lastVerified on auto offers from pages re-read unchanged", () => {
    const old = makeOffer({ id: "auto-keells-x", isSample: false, lastVerified: "2026-11-01", sourceUrl: "https://a.lk/p" });
    const other = makeOffer({ id: "auto-keells-y", isSample: false, lastVerified: "2026-11-01", sourceUrl: "https://a.lk/q" });
    const { offers } = applyResults([old, other], [{ offers: [], confirms: (o) => o.sourceUrl === "https://a.lk/p" }], TODAY);
    expect(offers.map((o) => o.lastVerified)).toEqual([TODAY, "2026-11-01"]);
  });
});

// ---------------------------------------------------------------------------
// Regression: junk produced by the first live run (2026-12-02)
// ---------------------------------------------------------------------------
import { isGoodTitle, looksLikeProductList, RULES_ID } from "../scripts/refresh/rules";

describe("rules reject what the first live run wrongly imported", () => {
  const singer = merchants.find((m) => m.id === "singer") as Merchant;
  const seylan = merchants.find((m) => m.id === "seylan") as Merchant;
  const lolc = merchants.find((m) => m.id === "lolc-finance") as Merchant;
  const run = (merchant: Merchant, text: string) => extractWithRules({ merchant, url: "https://x.lk/p", text, today: TODAY }, merchants);

  it("skips product catalogues whose % labels are computed from prices", () => {
    const catalogue = Array.from({ length: 12 }, (_, i) =>
      [`Samsung 55" Smart TV Model ${i}`, `Rs 289,999`, `Rs 299,999`, `3.33% off`].join("\n"),
    ).join("\n");
    expect(looksLikeProductList(catalogue.split("\n"))).toBe(true);
    expect(run(singer, catalogue)).toEqual([]);
  });

  it("skips banner fragments, buttons and computed percentages", () => {
    const page = `Card Promotions
Discount Range
Up to 80%
Up to 60%
View Deals
Get 40% off
only.
Applicable on purchases made using LOLC Credit Cards.
Rs 19,999
Save 16% off now
${"Lorem ipsum text about our services. ".repeat(10)}`;
    expect(run(seylan, page)).toEqual([]);
    expect(run(lolc, page)).toEqual([]);
  });

  it("isGoodTitle", () => {
    for (const bad of ["Rs 289,999", "Discount Range", "Up to 60%", "View Deals", "only.", "36 months Solar Terms and Conditions", "applicable on purchases"]) {
      expect(isGoodTitle(bad), bad).toBe(false);
    }
    for (const good of ["Weekend Grocery Savings", "Fuel Cashback", "Pizza Hut Tuesday Deal", "Christmas Gift Voucher Savings"]) {
      expect(isGoodTitle(good), good).toBe(true);
    }
  });

  it("pages read with older rules are read again", async () => {
    const state = emptyState();
    const text = BANK_PAGE;
    const fetchPage = async (url: string) => ({
      url: url.replace(/\/$/, ""),
      contentType: "text/html",
      body: url.includes("card-offers") ? `<div>${text.replace(/\n/g, "</div><div>")}</div>` : `<a href="/card-offers">Card Offers</a>`,
    });
    const ctx = { merchants: [sampath], existing: [], state, today: TODAY, log: () => {} };
    const options = { ai: null, fetchPage, sources: { maxPagesPerSource: 3, disabled: [] } };
    await refreshOfficialPages(ctx, options);
    const url = "https://www.sampath.lk/card-offers";
    expect(state.pages[url]?.extractor).toBe(RULES_ID);
    state.pages[url] = { ...state.pages[url]!, extractor: "rules" }; // as written by the first live run
    const again = await refreshOfficialPages(ctx, options);
    expect(again.reports?.[0]?.result).toBe("ok");
    expect(state.pages[url]?.extractor).toBe(RULES_ID);
  });
});

describe("discovery and links: problems seen on live sites", () => {
  it("ignores unfilled template links and product pages", () => {
    const links = extractLinks(
      `<a href="https://cargillsonline.com/ProductDetails/{{removeExp(cat.NAME)}}/{{x}}">Offer</a>
       <a href="/products?offers=1">Offers</a><a href="/promotions">Promotions</a>`,
      "https://cargillsonline.com/",
    );
    expect(links.map((l) => l.url)).toEqual(["https://cargillsonline.com/products?offers=1", "https://cargillsonline.com/promotions"]);
    expect(discoverPromoPages(links, "https://cargillsonline.com", 3)).toEqual(["https://cargillsonline.com/promotions"]);
  });

  it("repairs absolute URLs written as relative links", () => {
    const links = extractLinks(`<a href="/https://www.seylan.lk/promotions/cards">Card promotions</a>`, "https://www.seylan.lk/");
    expect(links[0]?.url).toBe("https://www.seylan.lk/promotions/cards");
  });
});

describe("GitHub Models: answers that are not JSON", () => {
  const page = { merchant: keells, url: "https://www.keellssuper.com/promotions", text: PAGE_TEXT, today: TODAY };

  it("reports the status and body instead of a JSON parse error", async () => {
    const plain = (async () => new Response("OK\n", { status: 200, headers: { "content-type": "text/plain" } })) as unknown as typeof fetch;
    await expect(createGitHubModelsExtractor({ token: "t", fetchImpl: plain })(page)).rejects.toThrow(/non-JSON body \(text\/plain\): "OK\\n"/);
  });

  it("re-POSTs to a redirect target instead of turning the request into a GET", async () => {
    const calls: { url: string; method?: string }[] = [];
    const redirecting = (async (url: string, init: RequestInit) => {
      calls.push({ url, method: init.method });
      if (calls.length === 1) return new Response(null, { status: 307, headers: { location: "https://models.example/inference/chat/completions" } });
      return new Response(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: '{"offers":[]}' } }] }), { status: 200 });
    }) as unknown as typeof fetch;
    await expect(createGitHubModelsExtractor({ token: "t", fetchImpl: redirecting })(page)).resolves.toEqual([]);
    expect(calls).toEqual([
      { url: GITHUB_MODELS_ENDPOINT, method: "POST" },
      { url: "https://models.example/inference/chat/completions", method: "POST" },
    ]);
  });

  it("keeps using AI after one bad answer, and stops after repeated failures", async () => {
    let calls = 0;
    const flaky = { name: "github-models" as const, extract: async () => { calls++; throw new Error("bad answer"); }, budget: 10 };
    const pages = ["a", "b", "c", "d", "e"].map((p) => `https://www.sampath.lk/offers-${p}`);
    const fetchPage = async (url: string) => ({
      url,
      contentType: "text/html",
      body: url === "https://www.sampath.lk" ? pages.map((p) => `<a href="${p}">Card offers ${p}</a>`).join("") : `<p>${BANK_PAGE.replace(/\n/g, "</p><p>")} ${url}</p>`,
    });
    const lines: string[] = [];
    await refreshOfficialPages(
      { merchants: [sampath], existing: [], state: emptyState(), today: TODAY, log: (l) => lines.push(l) },
      { ai: flaky, fetchPage, sources: { maxPagesPerSource: 5, disabled: [] } },
    );
    expect(calls).toBe(3);
    expect(lines.some((l) => l.includes("switched off for the rest of this run"))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Following listing pages to each offer's own page (how most bank sites work)
// ---------------------------------------------------------------------------
import { discoverOfferDetailLinks } from "../scripts/refresh/discover";
import { extractDetailWithRules } from "../scripts/refresh/rules";
import { rowsFromDiscovered, offersFromRow } from "@/lib/sources";

describe("offer pages linked from a listing", () => {
  const peoples = merchants.find((m) => m.id === "peoples-bank") as Merchant;
  const NAV = ["## Loans", "Apply for Personal Loan", "Exchange Rates", "Contact Us", "## Downloads & Notices", "Careers"];
  const page = (...content: string[]) => `<div>${[...NAV, ...content, ...NAV].join("</div><div>")}</div>`;
  const site: Record<string, string> = {
    "https://www.peoplesbank.lk": `<a href="/special-offers/">Special Offers</a>`,
    "https://www.peoplesbank.lk/special-offers": `${page("## Special Offers", "Hotel Galadari", "Odel", "Read more")}
      <a href="/promotion/hotel-galadari-20-off/">Hotel Galadari</a><a href="/promotion/odel-christmas-sale/">Odel</a>
      <a href="/promotion-category/travel/">Travel</a><a href="/loans/personal-loan/">Personal loan</a><a href="/about">About</a>`,
    "https://www.peoplesbank.lk/promotion/hotel-galadari-20-off": page(
      "## Hotel Galadari Colombo",
      "Enjoy 20% off on room rates and dining with People's Bank Credit Cards.",
      "Offer valid from 01st December 2026 to 31st March 2027",
      "Terms and conditions apply.",
    ),
    "https://www.peoplesbank.lk/promotion/odel-christmas-sale": page("## Odel Christmas Sale", "Visit any Odel outlet this season."),
  };
  const fetchPage = async (url: string) => {
    const key = url.replace(/\/$/, "");
    if (!(key in site)) throw new Error(`${url} answered 404`);
    return { url: key, contentType: "text/html", body: site[key]! };
  };

  it("finds offer detail links but not categories or unrelated pages", () => {
    const links = extractLinks(site["https://www.peoplesbank.lk/special-offers"]!, "https://www.peoplesbank.lk/special-offers/");
    expect(discoverOfferDetailLinks(links, "https://www.peoplesbank.lk/special-offers", 10)).toEqual([
      "https://www.peoplesbank.lk/promotion/hotel-galadari-20-off",
      "https://www.peoplesbank.lk/promotion/odel-christmas-sale",
    ]);
  });

  it("reads one offer per offer page, titled by the page's own heading", async () => {
    const result = await refreshOfficialPages(
      { merchants: [peoples], existing: [], state: emptyState(), today: TODAY, log: () => {} },
      { ai: null, fetchPage, sources: { maxPagesPerSource: 3, disabled: [] } },
    );
    expect(result.offers).toHaveLength(1);
    expect(result.offers[0]).toMatchObject({
      title: "Hotel Galadari Colombo – 20% off",
      discountPercent: 20,
      bankIds: ["peoples-bank"],
      cardTypes: ["credit"],
      validFrom: "2026-12-01",
      validUntil: "2027-03-31",
      sourceUrl: "https://www.peoplesbank.lk/promotion/hotel-galadari-20-off",
    });
    const reports = Object.fromEntries((result.reports ?? []).map((r) => [r.url, r]));
    expect(reports["https://www.peoplesbank.lk/promotion/hotel-galadari-20-off"]).toMatchObject({ result: "ok", via: "https://www.peoplesbank.lk/special-offers" });
    expect(reports["https://www.peoplesbank.lk/promotion/odel-christmas-sale"]).toMatchObject({ result: "no-offers" });

    // The Offer sources page counts offer pages under their listing page.
    const status = Object.fromEntries((result.reports ?? []).map(({ url, ...r }) => [url, { ...r, checkedOn: TODAY }]));
    const rows = rowsFromDiscovered(status);
    expect(rows.map((r) => r.url)).toEqual(["https://www.peoplesbank.lk/special-offers"]);
    expect(offersFromRow(rows[0]!, result.offers, TODAY)).toHaveLength(1);
  });

  it("ignores navigation shared with the listing and needs a discount", () => {
    const chrome = new Set(NAV);
    const input = (body: string) => ({ merchant: peoples, url: "https://x.lk/p", text: body, today: TODAY });
    expect(extractDetailWithRules(input([...NAV, "## Odel Christmas Sale", "Visit any Odel outlet."].join("\n")), merchants, chrome)).toEqual([]);
    const shop = merchants.find((m) => m.id === "keells") as Merchant;
    // A shop's offer page needs some substance (date, card, bank or minimum spend).
    expect(extractDetailWithRules({ ...input("## Weekend Vegetable Deal\nGet 20% off all vegetables"), merchant: shop }, merchants, new Set())).toEqual([]);
    expect(extractDetailWithRules({ ...input("## Weekend Vegetable Deal\nGet 20% off all vegetables until 31/12/2026"), merchant: shop }, merchants, new Set())).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Regression: layouts seen in the preview against the real sites (2026-12-02)
// ---------------------------------------------------------------------------
import { cleanName, isGenericHeading, isNameLike } from "../scripts/refresh/rules";

describe("real page layouts", () => {
  const seylan = merchants.find((m) => m.id === "seylan") as Merchant;
  const lolc = merchants.find((m) => m.id === "lolc-finance") as Merchant;
  const run = (merchant: Merchant, text: string) =>
    extractWithRules({ merchant, url: "https://x.lk/p", text, today: TODAY }, merchants).map((o) => o.title);

  it("Seylan card listing: heading name + one-line summary + READ MORE", () => {
    // As it reaches the text converter: headings hold unfilled template attributes.
    const html = `<h2>Card Promotions</h2><p>: Latest Promotions</p>
      <h3><a href="/promotions/cards/{{promo.slug}}">GALIS</a></h3><p>20% off for Seylan Credit Cards &amp; 10% Debit Cards...</p><p>READ MORE</p>
      <h3><a href="/x/{{p.slug}}">SOFTLOGIC BRANDS</a></h3><p>Upto 30% off for Seylan Credit Cards...</p><p>READ MORE</p>
      <p>&laquo; Previous</p>`;
    const text = htmlToText(html);
    expect(text).not.toContain("}}");
    expect(run(seylan, text)).toEqual(["Galis – 20% off", "Softlogic Brands – 30% off"]);
    const [galis] = extractWithRules({ merchant: seylan, url: "https://x.lk/p", text, today: TODAY }, merchants);
    expect(galis).toMatchObject({ description: "20% off for Seylan Credit Cards & 10% Debit Cards", cardTypes: ["credit", "debit"] });
  });

  it("LOLC-style sections: one offer per heading; prices and fragments are details", () => {
    const text = [
      "## Sinharaja Eco Camp",
      "20% OFF at Sinharaja Eco Camp for University Student Credit Cards",
      "## Packages are as follows",
      "LKR 8,000 (includes bed tea) – 20% off",
      "An advance payment is required to confirm your booking. 20% off applies.",
      "## Easy Payment Plans",
      "Singer Mega",
      "0% interest instalment plans up to 24 months",
      "Travel Period: Until 31st January 2027",
      "Finance Credit Cards.",
      "0% instalments up to 24 months on air tickets",
    ].join("\n");
    expect(run(lolc, text)).toEqual(["Sinharaja Eco Camp – 20% off", "Singer Mega – 0% instalments up to 24 months"]);
  });

  it("interest rates are not offers; room rates still are", () => {
    expect(run(lolc, "## Fixed Deposit Special\nEarn 12% interest p.a. on fixed deposits with LOLC")).toEqual([]);
    expect(run(lolc, "## Hotel Riverside\nEnjoy 20% off room rates with LOLC Credit Cards")).toEqual(["Hotel Riverside – 20% off"]);
  });

  it("name and heading helpers", () => {
    expect(cleanName('## slug}}">ORIENT HOTEL BANDARAWELA')).toBe("Orient Hotel Bandarawela");
    expect(cleanName("## DSI OFFER")).toBe("DSI Offer");
    for (const generic of ["Credit Card Offers දීමනා", "Aloka Offers", "Related Promotions", "Packages are as follows", "Card Promotions", "Share your feedback", "Subscribe to our newsletter"]) {
      expect(isGenericHeading(generic), generic).toBe(true);
    }
    for (const name of ["Singer Mega", "ARPICO FURNITURE", "Hotel Galadari", "Pizza Hut Tuesday Deal"]) expect(isNameLike(name), name).toBe(true);
    for (const notName of ["LKR 8,000 (includes bed tea)", "An advance payment is required to confirm your booking.", "Travel Period: Until 31st January 2027", "Finance Credit Cards.", "Packages are as follows"]) {
      expect(isNameLike(notName), notName).toBe(false);
    }
  });
});

describe("duplicates across a site's pages", () => {
  it("keeps an offer listed on two pages once", async () => {
    const page = `<div>## Singhe Hospitals</div><div>Special savings: 10% off with DFCC Debit Cards until 24/12/2026</div>${"<p>Terms and conditions apply to all promotions listed on this page.</p>".repeat(4)}`;
    const dfcc = merchants.find((m) => m.id === "dfcc") as Merchant;
    const site: Record<string, string> = {
      "https://www.dfcc.lk": `<a href="/cards/today-promotions">Promotions</a><a href="/personal/today-promotions">Today's promotions</a>`,
      "https://www.dfcc.lk/cards/today-promotions": page,
      "https://www.dfcc.lk/personal/today-promotions": page,
    };
    const fetchPage = async (url: string) => ({ url: url.replace(/\/$/, ""), contentType: "text/html", body: site[url.replace(/\/$/, "")] ?? "" });
    const result = await refreshOfficialPages(
      { merchants: [dfcc], existing: [], state: emptyState(), today: TODAY, log: () => {} },
      { ai: null, fetchPage, sources: { maxPagesPerSource: 3, disabled: [], maxDetailPages: 0 } },
    );
    expect(result.offers.map((o) => o.title)).toEqual(["Singhe Hospitals – 10% off"]);
  });
});

describe("preview feedback (second real run)", () => {
  const seylan = merchants.find((m) => m.id === "seylan") as Merchant;
  const dfcc = merchants.find((m) => m.id === "dfcc") as Merchant;
  const run = (merchant: Merchant, text: string) => extractWithRules({ merchant, url: "https://x.lk/p", text, today: TODAY }, merchants);

  it("links partners only from the offer's own name", () => {
    const [hilton] = run(seylan, "## Hilton Colombo - High TEA Offer\n10% off on high tea with Seylan Credit Cards. Also try Pizza Hut and Keells deals.");
    expect(hilton?.merchants).toEqual([]);
    const [softlogic] = run(seylan, "## Softlogic Brands\nUpto 30% off for Seylan Credit Cards at Singer and Abans too");
    expect(softlogic?.merchants).toEqual(["Softlogic"]);
  });

  it("doesn't use the publishing bank's own name as the offer name", () => {
    expect(run(dfcc, "## Easy Payment Plans\nDFCC\n0% instalments with DFCC Credit Cards").map((o) => o.title)).toEqual([]);
  });

  it("tidies names", () => {
    expect(cleanName("## TRIO LODGE,HABARANA")).toBe("Trio Lodge, Habarana");
  });
});

describe("offer pages: the bank's own name is not the offer name", () => {
  it("skips a heading that is just the publishing bank", () => {
    const dfcc = merchants.find((m) => m.id === "dfcc") as Merchant;
    const input = { merchant: dfcc, url: "https://x.lk/p", text: "## DFCC\n0% instalments with DFCC Credit Cards", today: TODAY };
    expect(extractDetailWithRules(input, merchants, new Set())).toEqual([]);
    const named = { ...input, text: "## DFCC\n## Pinnacle Showroom\n0% instalments up to 12 months with DFCC Credit Cards" };
    expect(extractDetailWithRules(named, merchants, new Set()).map((o) => o.title)).toEqual(["Pinnacle Showroom – 0% instalments up to 12 months"]);
  });
});

// ---------------------------------------------------------------------------
// Regression: BOC card offers (third preview against the real sites)
// ---------------------------------------------------------------------------
import { dateRange, isNotAName } from "../scripts/refresh/rules";

describe("BOC-style offer cards", () => {
  const boc = merchants.find((m) => m.id === "boc") as Merchant;
  const run = (text: string) => extractWithRules({ merchant: boc, url: "https://www.boc.lk/x", text, today: TODAY }, merchants);
  const page = [
    "25% OFF*",
    "## Keells",
    "25% off on Fresh Vegetables, Fruits, Seafood & Meat for BOC Credit Cardholders On Thursdays from 03rd to 31st December 2026",
    "20% OFF*",
    "## Andriyala, Haputale",
    "Haputale, Sri Lanka",
    "20% off for BOC Credit & Debit Cardholders",
    "15% OFF*",
    "## Centauria Lake",
    "Embilipitiya, Sri Lanka",
    "Reservations - 077 765 3402 / 047 223 0514",
    "15% off for BOC Credit Cardholders. Commercial Bank cards not eligible.",
    "## Supermarkets",
    "25% off for BOC Credit Cardholders",
  ].join("\n");

  it("names offers after the card heading, not locations, phone lines or categories", () => {
    expect(run(page).map((o) => o.title)).toEqual(["Keells – 25% off", "Andriyala, Haputale – 20% off", "Centauria Lake – 15% off"]);
  });

  it("only the publishing bank's cards, and the right dates and days", () => {
    const [keells] = run(page);
    expect(keells).toMatchObject({ banks: [], merchants: ["Keells"], days: ["thu"], validFrom: "2026-12-03", validUntil: "2026-12-31" });
    const accepted = acceptExtracted(keells!, { merchant: boc, merchants, pageUrl: "https://www.boc.lk/x", pageText: page, today: TODAY });
    expect(accepted.offer?.bankIds).toEqual(["boc"]);
  });

  it("dateRange", () => {
    expect(dateRange("On 13th & 27th December 2026", TODAY)).toMatchObject({ validFrom: "2026-12-13", validUntil: "2026-12-27" });
    expect(dateRange("Valid till 31st January 2027", TODAY)).toMatchObject({ validFrom: null, validUntil: "2027-01-31" });
    expect(dateRange("Starting from 05th January 2027", TODAY)).toMatchObject({ validFrom: "2027-01-05", validUntil: null });
    expect(dateRange("Expiration - 31/12/2026", TODAY)).toMatchObject({ validUntil: "2026-12-31" });
    expect(dateRange("no dates here", TODAY)).toMatchObject({ validFrom: null, validUntil: null, count: 0 });
  });

  it("isNotAName", () => {
    for (const bad of ["Supermarkets", "Category", "Travel and Leisure", "Haputale, Sri Lanka", "Reservations - 081 220 4646", "Inquiries: 077 422 3430"]) {
      expect(isNotAName(bad), bad).toBe(true);
    }
    for (const good of ["Keells", "Andriyala, Haputale", "Lavanga Resort & Spa", "Cargills Food City"]) expect(isNotAName(good), good).toBe(false);
  });
});

describe("lists of days", () => {
  it("reads 'On 02nd, 06th, … & 30th December 2026' as 2–30 December", () => {
    expect(dateRange("On 02nd, 06th, 09th, 23rd, 27th & 30th December 2026", TODAY)).toMatchObject({ validFrom: "2026-12-02", validUntil: "2026-12-30" });
  });
  it("'Merchant' is not a name", () => {
    expect(isNotAName("Merchant")).toBe(true);
    expect(isNotAName("Participating outlets")).toBe(true);
    expect(isNotAName("Cash Advances")).toBe(true);
    expect(isNotAName("Balance Transfer")).toBe(true);
    expect(isNotAName("Utility Payments")).toBe(true);
  });
});

describe("offer page with a related-promotions box", () => {
  it("takes the nearest heading above the discount line, even if the listing shows it too", () => {
    const seylan = merchants.find((m) => m.id === "seylan") as Merchant;
    const chrome = new Set(["## Prasad Fashion Square", "## Avirate", "Menu", "Contact Us"]);
    const text = ["Menu", "## Prasad Fashion Square", "Enjoy 20% off with your Seylan Credit & 10% off with Debit Cards", "Valid from 24th to 25th December 2026", "## Related Promotions", "## Avirate", "Enjoy 20% off at Avirate", "Contact Us"].join("\n");
    const [offer] = extractDetailWithRules({ merchant: seylan, url: "https://x.lk/p", text, today: TODAY }, merchants, chrome);
    expect(offer).toMatchObject({ title: "Prasad Fashion Square – 20% off", validFrom: "2026-12-24", validUntil: "2026-12-25" });
  });
});

// ---------------------------------------------------------------------------
// Sitemaps: finding offer pages on sites whose homepage is built with JavaScript
// ---------------------------------------------------------------------------
import { parseSitemap, parseSitemapDirectives, pickChildSitemaps } from "../scripts/refresh/discover";

describe("sitemaps", () => {
  it("parses robots.txt directives, sitemap indexes and URL sets", () => {
    expect(parseSitemapDirectives("User-agent: *\nDisallow: /cart\nSitemap: https://x.lk/sitemap_index.xml\nsitemap: http://x.lk/old.xml")).toEqual(["https://x.lk/sitemap_index.xml"]);
    expect(parseSitemap(`<?xml version="1.0"?><sitemapindex><sitemap><loc>https://x.lk/page-sitemap.xml</loc></sitemap></sitemapindex>`)).toEqual({ index: true, urls: ["https://x.lk/page-sitemap.xml"] });
    expect(parseSitemap(`<urlset><url><loc><![CDATA[ https://x.lk/promotions?a=1&amp;b=2 ]]></loc></url></urlset>`).urls).toEqual(["https://x.lk/promotions?a=1&b=2"]);
    expect(pickChildSitemaps(["https://x.lk/product-sitemap.xml", "https://x.lk/page-sitemap.xml", "https://x.lk/offers-sitemap.xml"], 2)).toEqual([
      "https://x.lk/offers-sitemap.xml",
      "https://x.lk/page-sitemap.xml",
    ]);
  });

  it("falls back to the sitemap when the homepage shows no offer links", async () => {
    const hnb = merchants.find((m) => m.id === "hnb") as Merchant;
    const site: Record<string, string> = {
      "https://www.hnb.lk": `<div id="app"></div><script src="/app.js"></script>`,
      "https://www.hnb.lk/robots.txt": "User-agent: *\nSitemap: https://www.hnb.lk/sitemap_index.xml",
      "https://www.hnb.lk/sitemap_index.xml": `<sitemapindex><sitemap><loc>https://www.hnb.lk/page-sitemap.xml</loc></sitemap></sitemapindex>`,
      "https://www.hnb.lk/page-sitemap.xml": `<urlset><url><loc>https://www.hnb.lk/about-us</loc></url><url><loc>https://www.hnb.lk/personal/card-offers</loc></url></urlset>`,
      "https://www.hnb.lk/personal/card-offers": `<div>## Pizza Hut Weekend</div><div>Enjoy 15% off with HNB Credit Cards until 31/12/2026</div>${"<p>Terms and conditions apply to all card offers.</p>".repeat(4)}`,
    };
    const fetchPage = async (url: string) => {
      const key = url.replace(/\/$/, "");
      if (!(key in site)) throw new Error(`${url} answered 404`);
      return { url: key, contentType: key.endsWith(".xml") ? "application/xml" : "text/html", body: site[key]! };
    };
    const lines: string[] = [];
    const result = await refreshOfficialPages(
      { merchants: [hnb], existing: [], state: emptyState(), today: TODAY, log: (l) => lines.push(l) },
      { ai: null, fetchPage, sources: { maxPagesPerSource: 3, disabled: [] } },
    );
    expect(lines.some((l) => l.includes("found in the sitemap"))).toBe(true);
    expect(result.offers.map((o) => o.title)).toEqual(["Pizza Hut Weekend – 15% off"]);
  });
});

describe("fourth preview feedback", () => {
  it("card products, headlines with percentages and navigation words aren't names", () => {
    for (const bad of ["Rewards Visa Signature Credit Card", "Cathay Mastercard", "Menu", "100% Cashback on PickMe Pass Monthly Subscription", "Highlight Links", "Downloads & Notices", "Earn", "Savings Promotion"]) {
      expect(isNotAName(bad), bad).toBe(true);
    }
    expect(isNotAName("Bio-xin Cosmeceuticals")).toBe(false);
  });
  it("links the most specific merchant", () => {
    expect(matchMerchantId("Softlogic GLOMARK", merchants, "shop")).toBe("glomark");
    expect(matchMerchantId("Glomark – Softlogic Supermarkets", merchants, "shop")).toBe("glomark");
    expect(matchMerchantId("Softlogic", merchants, "shop")).toBe("softlogic");
  });
});

describe("rendered bank listings (rules@5)", () => {
  const ms = merchants as unknown as Merchant[];
  const bank = ms.find((m) => m.type === "bank")!;
  it("reads offers stated in headlines with ISO dates", () => {
    const text = "## Up to 12 months 0% installments at Ashadi Jewellers\n## Valid Until 2026-12-31";
    const offers = extractWithRules({ merchant: bank, text, today: "2026-12-03" } as never, ms);
    expect(offers).toHaveLength(1);
    expect(offers[0]!.title).toMatch(/^Ashadi Jewellers/);
    expect(offers[0]!.validUntil).toBe("2026-12-31");
  });
  it("reads card layout: value, name, eligibility", () => {
    const text = "Hotels\n20% Discount\nOceanfront Condos\nFor all Sampath Credit Cards";
    const offers = extractWithRules({ merchant: bank, text, today: "2026-12-03" } as never, ms);
    expect(offers.map((o) => o.title)).toContain("Oceanfront Condos – 20% off");
  });
  it("does not use repeated identical dates as a range", () => {
    const text = "## Valid Until 2026-12-31\nValid until 31/12/2026\n## Grand Hotel – 25% off";
    expect(dateRange(text, "2026-12-03").validFrom).toBeNull();
  });
  it("rejects machines and plans as merchant names", () => {
    expect(isNotAName("Cash Recycler Machine")).toBe(true);
    expect(isNotAName("Easy Cash Installment Plan")).toBe(true);
    expect(isNotAName("Colombo 07")).toBe(true);
    expect(isNotAName("Information")).toBe(true);
    for (const bad of ["Weekday Discounts (Sun", "Suspension parts, Bearing & Filters)", "Wattala, Galle, Kotte, Kandy", "Weekends", "Repair", "Anything at Supun", "Lolc Finance PLC - Sitewide", "Lolc Finance Credit 111 Minute Deal"]) expect(isNotAName(bad), bad).toBe(true);
    for (const good of ["Maalu Maalu Resort & Spa, Pasikuda", "Premadasa & Co. (Jewellers)", "Abans / BuyAbans", "Kelly Felder"]) expect(isNotAName(good), good).toBe(false);
    expect(isGoodTitle("Apply NOW – 75% off")).toBe(false);
  });
});

describe("long bank listings (rules@6)", () => {
  const ms = merchants as unknown as Merchant[];
  const hnb = ms.find((m) => m.id === "hnb")!;
  it("keeps shops whose names start with 'New' and reads more than 25 offers on one page", () => {
    const shops = ["New Jayalalitha Jewellers", ...Array.from({ length: 40 }, (_, i) => `Jeweller Number${String.fromCharCode(65 + (i % 26))}${i} Stores`)];
    const text = shops.map((s) => `## Up to 12 months 0% installments at ${s}\n## Valid Until 2026-12-31\nView More`).join("\n");
    const offers = extractWithRules({ merchant: hnb, url: "x", text, today: "2026-12-03" } as never, ms);
    expect(offers.length).toBe(41);
    expect(offers[0]!.title).toBe("New Jayalalitha Jewellers – 0% instalments up to 12 months");
    expect(extractWithRules({ merchant: hnb, url: "x", text: "## Up to 20% off at New Offers", today: "2026-12-03" } as never, ms)).toHaveLength(0);
  });
});

describe("offer names for de-duplication", () => {
  it("ignores company suffixes and punctuation", async () => {
    const { offerName } = await import("../scripts/refresh/adapters/official-pages");
    expect(offerName("Laugfs Supermarkets (Pvt) Limited – 20% off")).toBe("laugfs supermarkets");
    expect(offerName("Hotel Sudu Araliya (Pvt) Ltd – 40% off")).toBe("hotel sudu araliya");
    expect(offerName("Abans PLC – 0% instalments up to 40 months")).toBe("abans");
  });
});

describe("de-duplication across runs", () => {
  it("drops a fresh listing copy when an earlier run kept the dated offer-page copy", () => {
    const page = makeOffer({ id: "auto-sampath-aaa", merchantId: "sampath", title: "Oceanfront Condos – 20% off", kind: "percent", discountPercent: 20, validUntil: "2027-03-31", sourceUrl: "https://www.sampath.lk/offer/3839", isSample: false });
    const listing = makeOffer({ id: "auto-sampath-bbb", merchantId: "sampath", title: "Oceanfront Condos (Pvt) Ltd – 20% off", kind: "percent", discountPercent: 20, validUntil: null, sourceUrl: "https://www.sampath.lk/offers", isSample: false });
    const other = makeOffer({ id: "auto-sampath-ccc", merchantId: "sampath", title: "Oceanfront Villas – 20% off", kind: "percent", discountPercent: 20, validUntil: null, sourceUrl: "https://www.sampath.lk/offers", isSample: false });
    const out = applyResults([page], [{ adapterId: "official-pages", offers: [listing, other] } as never], "2026-12-03");
    expect(out.offers.map((o) => o.id).sort()).toEqual(["auto-sampath-aaa", "auto-sampath-ccc"]);
  });
});

describe("pages and names that are never offers", () => {
  it("skips expired-promotions pages and 'Homepage' as an offer name", async () => {
    const { discoverPromoPages } = await import("../scripts/refresh/discover");
    const home = "https://shop.lk/";
    expect(
      discoverPromoPages(
        [
          { url: "https://shop.lk/promotions/", text: "Promotions" },
          { url: "https://shop.lk/expired-promotions/", text: "Expired promotions" },
          { url: "https://shop.lk/past-offers", text: "Past offers" },
        ],
        home,
        5,
      ),
    ).toEqual(["https://shop.lk/promotions"]);
  });
});
