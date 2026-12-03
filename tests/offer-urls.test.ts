import { describe, expect, it } from "vitest";
import merchantsJson from "@/data/merchants.json";
import { inferMerchantId, isOfficialSite, normalizeUrl, readSourceStatus, validateOfferUrls } from "@/data/sources";
import type { Merchant, SourceStatus } from "@/data/types";
import { DataValidationError, validateData } from "@/data/validate";
import { isWorking, offersFromRow, rowsForMerchant, rowsFromDiscovered, rowsFromListed, shortUrl } from "@/lib/sources";
import { addOfferUrl } from "../scripts/offer-urls";
import { refreshOfficialPages } from "../scripts/refresh/adapters/official-pages";
import { buildSourceStatus } from "../scripts/refresh/run";
import { emptyState } from "../scripts/refresh/state";
import { RULES_ID } from "../scripts/refresh/rules";
import { makeOffer } from "./fixtures";

const merchants = validateData(merchantsJson, []).merchants;
const sampath = merchants.find((m) => m.id === "sampath") as Merchant;
const keells = merchants.find((m) => m.id === "keells") as Merchant;
const TODAY = "2026-12-02";

function issues(raw: unknown): string[] {
  try {
    validateOfferUrls(raw, merchants);
    return [];
  } catch (error) {
    if (error instanceof DataValidationError) return error.issues;
    throw error;
  }
}

describe("normalizeUrl / inferMerchantId / isOfficialSite", () => {
  it("normalises host case, fragments, default ports and trailing slashes", () => {
    expect(normalizeUrl("https://WWW.Sampath.LK:443/Card-Offers/#top")).toBe("https://www.sampath.lk/Card-Offers");
    expect(normalizeUrl("https://www.sampath.lk/")).toBe("https://www.sampath.lk");
    expect(normalizeUrl("https://www.sampath.lk/offers/?type=card")).toBe("https://www.sampath.lk/offers/?type=card");
  });
  it("infers the merchant from its website, including subdomains", () => {
    expect(inferMerchantId("https://sampath.lk/promotions", merchants)).toBe("sampath");
    expect(inferMerchantId("https://cards.sampath.lk/offers", merchants)).toBe("sampath");
    expect(inferMerchantId("https://deals.example.lk/x", merchants)).toBeNull();
    expect(inferMerchantId("nonsense", merchants)).toBeNull();
  });
  it("isOfficialSite", () => {
    expect(isOfficialSite("https://cards.sampath.lk/x", sampath)).toBe(true);
    expect(isOfficialSite("https://deals.example.lk/x", sampath)).toBe(false);
    expect(isOfficialSite("bad", sampath)).toBe(false);
  });
});

describe("validateOfferUrls", () => {
  it("accepts entries, infers merchants and applies defaults", () => {
    const urls = validateOfferUrls(
      {
        $comment: "x",
        urls: [
          { url: "https://www.sampath.lk/card-offers/", label: "Card offers" },
          { url: "https://deals.example.lk/keells", merchantId: "keells", enabled: false, notes: "Aggregator page" },
        ],
      },
      merchants,
    );
    expect(urls).toEqual([
      { url: "https://www.sampath.lk/card-offers", merchantId: "sampath", label: "Card offers", enabled: true },
      { url: "https://deals.example.lk/keells", merchantId: "keells", enabled: false, notes: "Aggregator page" },
    ]);
  });
  it("rejects bad files and entries with clear messages", () => {
    expect(issues([])).toEqual(['offer-urls.json: must be an object like { "urls": [ ... ] }']);
    const found = issues({
      urls: [
        { url: "http://www.sampath.lk/offers" },
        { url: "https://www.sampath.lk/a" },
        { url: "https://WWW.sampath.lk/a/" },
        { url: "https://deals.example.lk/x" },
        { url: "https://deals.example.lk/y", merchantId: "nobody" },
        { url: "https://www.sampath.lk/b", colour: "red" },
      ],
    });
    expect(found.some((i) => i.startsWith("offer-urls[0].url") && i.includes("https"))).toBe(true);
    expect(found).toContain("offer-urls[2]: https://www.sampath.lk/a is already listed at offer-urls[1]");
    expect(found.some((i) => i.startsWith("offer-urls[3]: can't tell which merchant"))).toBe(true);
    expect(found).toContain('offer-urls[4]: unknown merchantId "nobody"');
    expect(found.some((i) => i.startsWith("offer-urls[5]"))).toBe(true);
  });
  it("the shipped file is valid", async () => {
    const file = await import("@/data/offer-urls.json");
    expect(() => validateOfferUrls(file.default, merchants)).not.toThrow();
  });
});

describe("readSourceStatus", () => {
  it("keeps valid entries and drops broken ones", () => {
    const status = readSourceStatus({
      pages: {
        "https://www.sampath.lk/card-offers": { merchantId: "sampath", origin: "listed", checkedOn: TODAY, result: "ok", offers: 3 },
        "https://bad.lk/x": { merchantId: "sampath", origin: "listed", checkedOn: "yesterday", result: "ok", offers: 1 },
        "http://insecure.lk": { merchantId: "sampath", origin: "listed", checkedOn: TODAY, result: "ok", offers: 1 },
      },
    });
    expect(Object.keys(status)).toEqual(["https://www.sampath.lk/card-offers"]);
    expect(readSourceStatus(null)).toEqual({});
  });
});

describe("addOfferUrl (npm run url:add)", () => {
  const empty = { $comment: "c", urls: [] as unknown[] };
  it("adds a normalised entry and leaves out an inferable merchantId", () => {
    const next = addOfferUrl(empty, { url: "https://WWW.sampath.lk/card-offers/#x", label: "Card offers" }, merchants);
    expect(next).toEqual({ $comment: "c", urls: [{ url: "https://www.sampath.lk/card-offers", label: "Card offers" }] });
  });
  it("stores merchantId for other sites, supports paused entries, and rejects problems", () => {
    const next = addOfferUrl(empty, { url: "https://deals.example.lk/keells", merchantId: "keells", enabled: false, notes: "n" }, merchants);
    expect(next.urls[0]).toEqual({ url: "https://deals.example.lk/keells", merchantId: "keells", enabled: false, notes: "n" });
    expect(() => addOfferUrl(next, { url: "https://deals.example.lk/keells/", merchantId: "keells" }, merchants)).toThrow(DataValidationError);
    expect(() => addOfferUrl(empty, { url: "http://x.lk" }, merchants)).toThrow("not an https");
    expect(() => addOfferUrl(empty, { url: "https://unknown.lk" }, merchants)).toThrow("--merchant");
  });
});

describe("listed URLs in the refresh pipeline", () => {
  const PAGE = `Weekend Grocery Savings
Enjoy 15% off at Keells Super with Sampath Bank Credit Cards every Saturday and Sunday. Valid till 31/01/2027
Fuel Cashback
Get 5% cashback on fuel with Sampath Credit Cards until 31/12/2026
${"More details about our card promotions and terms apply. ".repeat(5)}`;
  const site: Record<string, string> = {
    "https://www.sampath.lk": `<a href="/about">About</a>`,
    "https://deals.example.lk/sampath": `<div>${PAGE.replace(/\n/g, "</div><div>")}</div>`,
    "https://www.sampath.lk/moved": "",
  };
  const fetchPage = async (url: string) => {
    if (url === "https://www.sampath.lk/old") return { url: "https://www.sampath.lk/new", contentType: "text/html", body: site["https://deals.example.lk/sampath"]! };
    if (url === "https://www.sampath.lk/blocked") throw new Error("robots.txt disallows /blocked on www.sampath.lk");
    const body = site[url];
    if (body === undefined) throw new Error("www.sampath.lk answered 500");
    return { url, contentType: "text/html", body };
  };
  const listed = [
    { url: "https://deals.example.lk/sampath", merchantId: "sampath", enabled: true },
    { url: "https://www.sampath.lk/old", merchantId: "sampath", enabled: true },
    { url: "https://www.sampath.lk/blocked", merchantId: "sampath", enabled: true },
    { url: "https://www.sampath.lk/moved", merchantId: "sampath", enabled: true },
    { url: "https://www.sampath.lk/paused", merchantId: "sampath", enabled: false },
  ];

  it("reads listed pages on any site, and reports each page's outcome", async () => {
    const result = await refreshOfficialPages(
      { merchants: [sampath, keells], existing: [], state: emptyState(), today: TODAY, log: () => {}, offerUrls: listed },
      { ai: null, fetchPage, sources: { maxPagesPerSource: 3, disabled: [] } },
    );
    expect(result.offers.filter((o) => o.sourceUrl === "https://deals.example.lk/sampath").length).toBe(2);
    const byUrl = Object.fromEntries((result.reports ?? []).map((r) => [r.url, r]));
    expect(byUrl["https://deals.example.lk/sampath"]).toMatchObject({ origin: "listed", result: "ok", offers: 2, extractor: RULES_ID });
    expect(byUrl["https://www.sampath.lk/old"]).toMatchObject({ result: "ok", finalUrl: "https://www.sampath.lk/new" });
    expect(byUrl["https://www.sampath.lk/blocked"]).toMatchObject({ result: "blocked" });
    expect(byUrl["https://www.sampath.lk/moved"]).toMatchObject({ result: "no-text" });
    expect(byUrl["https://www.sampath.lk/paused"]).toBeUndefined();
  });

  it("still reads listed pages when homepage search is disabled, and reports unchanged pages", async () => {
    const state = emptyState();
    const ctx = { merchants: [sampath], existing: [], state, today: TODAY, log: () => {}, offerUrls: listed.slice(0, 1) };
    const options = { ai: null, fetchPage, sources: { maxPagesPerSource: 3, disabled: ["sampath"] } };
    const first = await refreshOfficialPages(ctx, options);
    expect(first.offers).toHaveLength(2);
    const second = await refreshOfficialPages({ ...ctx, existing: first.offers }, options);
    expect(second.reports?.[0]).toMatchObject({ result: "unchanged", offers: 2 });
  });
});

describe("buildSourceStatus", () => {
  const s = (checkedOn: string, origin: SourceStatus["origin"] = "discovered"): SourceStatus => ({ merchantId: "sampath", origin, checkedOn, result: "ok", offers: 1 });
  it("uses this run's reports, keeps listed pages and recent history, drops old discovered pages", () => {
    const previous = { "https://a.lk/listed": s("2026-10-01", "listed"), "https://a.lk/recent": s("2026-11-25"), "https://a.lk/old": s("2026-10-01"), "https://a.lk/now": s("2026-11-01") };
    const next = buildSourceStatus(
      previous,
      [{ url: "https://a.lk/now", merchantId: "sampath", origin: "discovered", result: "no-offers", offers: 0 }],
      [{ url: "https://a.lk/listed", merchantId: "sampath", enabled: true }],
      TODAY,
    );
    expect(Object.keys(next)).toEqual(["https://a.lk/listed", "https://a.lk/now", "https://a.lk/recent"]);
    expect(next["https://a.lk/now"]).toMatchObject({ result: "no-offers", checkedOn: TODAY });
  });
});

describe("site helpers (src/lib/sources)", () => {
  const status: Record<string, SourceStatus> = {
    "https://www.sampath.lk/card-offers": { merchantId: "sampath", origin: "listed", checkedOn: TODAY, result: "ok", offers: 1, finalUrl: "https://www.sampath.lk/cards/offers" },
    "https://www.sampath.lk/promotions": { merchantId: "sampath", origin: "discovered", checkedOn: TODAY, result: "unchanged", offers: 0 },
    "https://www.keellssuper.com/deals": { merchantId: "keells", origin: "discovered", checkedOn: TODAY, result: "error", offers: 0 },
  };
  const listed = [
    { url: "https://www.sampath.lk/card-offers", merchantId: "sampath", enabled: true, label: "Card offers" },
    { url: "https://www.sampath.lk/promotions", merchantId: "sampath", enabled: false },
  ];

  it("builds rows for the sources page and merchant pages", () => {
    expect(rowsFromListed(listed, status)[0]?.status?.result).toBe("ok");
    expect(rowsFromDiscovered(status).map((r) => r.url)).toEqual(["https://www.sampath.lk/promotions", "https://www.keellssuper.com/deals"]);
    expect(rowsFromDiscovered(status, "keells")).toHaveLength(1);
    expect(rowsForMerchant("sampath", listed, status).map((r) => r.url)).toEqual(["https://www.sampath.lk/card-offers", "https://www.sampath.lk/promotions"]);
  });

  it("counts current offers from a page, including after a redirect", () => {
    const offers = [
      makeOffer({ id: "a", sourceUrl: "https://www.sampath.lk/cards/offers" }),
      makeOffer({ id: "b", sourceUrl: "https://www.sampath.lk/card-offers", validUntil: "2026-11-01" }),
      makeOffer({ id: "c", sourceUrl: "https://elsewhere.lk" }),
    ];
    const row = rowsFromListed(listed, status)[0]!;
    expect(offersFromRow(row, offers, TODAY).map((o) => o.id)).toEqual(["a"]);
  });

  it("isWorking and shortUrl", () => {
    const rows = rowsFromListed(listed, status);
    expect(rows.map(isWorking)).toEqual([true, false]);
    expect(shortUrl("https://www.sampath.lk/card-offers/")).toBe("sampath.lk/card-offers");
    expect(shortUrl("https://x.lk/?q=1")).toBe("x.lk/?q=1");
    expect(shortUrl("not a url")).toBe("not a url");
  });
});

describe("pages that need a headless browser", () => {
  it("renders listed pages marked render, and the offer pages found on them; other pages use plain fetches", async () => {
    const rendered: string[] = [];
    const fetched: string[] = [];
    const listing = `<div>## Card Offers</div><a href="/sampath-cards/credit-card-offer/321">Hill Resort</a>${"<p>Terms and conditions apply to all card offers.</p>".repeat(4)}`;
    const detail = `<div>## Hill Resort Kandy</div><div>Enjoy 30% off on room rates with Sampath Credit Cards until 31/01/2027</div>${"<p>Terms and conditions apply to all card offers.</p>".repeat(4)}`;
    const renderer = {
      render: async (url: string) => {
        rendered.push(url);
        return { url, contentType: "text/html", body: url.endsWith("/321") ? detail : listing };
      },
      close: async () => {},
    };
    const fetchPage = async (url: string) => {
      fetched.push(url);
      return { url, contentType: "text/html", body: "<p>Nothing here</p>" };
    };
    const sampathBank = merchants.find((m) => m.id === "sampath") as Merchant;
    const result = await refreshOfficialPages(
      {
        merchants: [sampathBank],
        existing: [],
        state: emptyState(),
        today: TODAY,
        log: () => {},
        offerUrls: [{ url: "https://www.sampath.lk/sampath-cards/credit-card-offer?firstTab=hotels", merchantId: "sampath", enabled: true, render: true }],
      },
      { ai: null, fetchPage, renderer, sources: { maxPagesPerSource: 3, disabled: [] } },
    );
    expect(rendered).toEqual([
      "https://www.sampath.lk/sampath-cards/credit-card-offer?firstTab=hotels",
      "https://www.sampath.lk/sampath-cards/credit-card-offer/321",
    ]);
    // The homepage search (and its sitemap fallback) still use plain fetches.
    expect(fetched).toEqual(["https://www.sampath.lk", "https://www.sampath.lk/robots.txt", "https://www.sampath.lk/sitemap.xml"]);
    expect(result.offers.map((o) => o.title)).toEqual(["Hill Resort Kandy – 30% off"]);
  });

  it("validates the render flag", () => {
    expect(validateOfferUrls({ urls: [{ url: "https://www.hnb.lk/card-promotion", render: true }] }, merchants)).toEqual([
      { url: "https://www.hnb.lk/card-promotion", merchantId: "hnb", enabled: true, render: true },
    ]);
  });
});
