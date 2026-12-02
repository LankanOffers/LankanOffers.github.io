import { describe, expect, it } from "vitest";
import { createTranslator, interpolate, plural } from "@/i18n";
import {
  expiryInfo,
  formatChannels,
  formatDate,
  formatDays,
  formatLKR,
  formatNumberLK,
  hashString,
  initials,
  monogramColor,
  validityText,
  valueBadgeText,
} from "@/lib/format";
import type { Offer } from "@/data/types";

const t = createTranslator("en");
const badge = (o: Partial<Offer>) => valueBadgeText({ kind: "other", ...o } as Offer, t);

describe("LKR formatting", () => {
  it("uses en-LK thousands separators", () => {
    expect(formatNumberLK(2000)).toBe("2,000");
    expect(formatNumberLK(1250000)).toBe("1,250,000");
    expect(formatLKR(2000)).toBe("LKR 2,000");
    expect(formatLKR(500)).toBe("LKR 500");
  });
});

describe("valueBadgeText for every OfferKind", () => {
  it("percent", () => {
    expect(badge({ kind: "percent", discountPercent: 25 })).toBe("25% OFF");
    expect(badge({ kind: "percent", discountPercent: 12.5 })).toBe("12.5% OFF");
    expect(badge({ kind: "percent" })).toBe("Discount");
  });
  it("flat", () => {
    expect(badge({ kind: "flat", discountAmountLKR: 2000 })).toBe("LKR 2,000 OFF");
    expect(badge({ kind: "flat" })).toBe("Discount");
  });
  it("emi", () => {
    expect(badge({ kind: "emi", emiMonths: 24 })).toBe("0% EMI · 24 mo");
    expect(badge({ kind: "emi" })).toBe("0% EMI");
  });
  it("bogo", () => expect(badge({ kind: "bogo" })).toBe("Buy X Get Y"));
  it("cashback", () => {
    expect(badge({ kind: "cashback", discountPercent: 5 })).toBe("5% cashback");
    expect(badge({ kind: "cashback", discountAmountLKR: 1500 })).toBe("LKR 1,500 cashback");
    expect(badge({ kind: "cashback" })).toBe("Cashback");
  });
  it("free_delivery", () => expect(badge({ kind: "free_delivery" })).toBe("Free delivery"));
  it("bundle", () => {
    expect(badge({ kind: "bundle" })).toBe("Bundle deal");
    expect(badge({ kind: "bundle", discountPercent: 15 })).toBe("Bundle · 15% OFF");
  });
  it("other", () => {
    expect(badge({ kind: "other" })).toBe("Special offer");
    expect(badge({ kind: "other", discountPercent: 30 })).toBe("30% OFF");
    expect(badge({ kind: "other", discountAmountLKR: 750 })).toBe("LKR 750 OFF");
  });
});

describe("expiryInfo", () => {
  const today = "2026-12-02";
  it("covers every case", () => {
    expect(expiryInfo({ validFrom: null, validUntil: "2026-12-02" }, today, t)).toEqual({ text: "Ends today", tone: "danger" });
    expect(expiryInfo({ validFrom: null, validUntil: "2026-12-03" }, today, t)).toEqual({ text: "Ends tomorrow", tone: "warning" });
    expect(expiryInfo({ validFrom: null, validUntil: "2026-12-05" }, today, t)).toEqual({ text: "Ends in 3 days", tone: "warning" });
    expect(expiryInfo({ validFrom: null, validUntil: "2026-12-31" }, today, t)).toEqual({ text: "Ends 31 Dec 2026", tone: "neutral" });
    expect(expiryInfo({ validFrom: null, validUntil: null }, today, t)).toEqual({ text: "No end date", tone: "neutral" });
    expect(expiryInfo({ validFrom: null, validUntil: "2026-12-01" }, today, t)).toEqual({ text: "Expired", tone: "danger" });
    expect(expiryInfo({ validFrom: "2026-12-03", validUntil: null }, today, t).text).toBe("Starts tomorrow");
    expect(expiryInfo({ validFrom: "2027-04-01", validUntil: null }, today, t).text).toBe("Starts 1 Apr 2027");
  });
});

describe("other formatters", () => {
  it("formatDays orders Monday-first", () => {
    expect(formatDays(["sun", "sat"], t)).toBe("Sat · Sun");
    expect(formatDays(["fri", "mon"], t)).toBe("Mon · Fri");
  });
  it("formatChannels", () => expect(formatChannels(["online", "in_store", "app"], t)).toBe("Online, In-store, App"));
  it("formatDate", () => expect(formatDate("2027-01-05")).toBe("5 Jan 2027"));
  it("validityText", () => {
    expect(validityText({ validFrom: "2026-12-01", validUntil: "2026-12-31" }, t)).toBe("1 Dec 2026 to 31 Dec 2026");
    expect(validityText({ validFrom: "2026-11-11", validUntil: "2026-11-11" }, t)).toBe("11 Nov 2026");
    expect(validityText({ validFrom: "2026-12-01", validUntil: null }, t)).toBe("From 1 Dec 2026");
    expect(validityText({ validFrom: null, validUntil: "2026-12-31" }, t)).toBe("Until 31 Dec 2026");
    expect(validityText({ validFrom: null, validUntil: null }, t)).toBe("No fixed dates");
  });
  it("initials", () => {
    expect(initials("Cargills Food City")).toBe("CF");
    expect(initials("KFC")).toBe("KF");
    expect(initials("People's Bank")).toBe("PB");
    expect(initials("Abans / BuyAbans")).toBe("AB");
    expect(initials("   ")).toBe("?");
  });
  it("monogram colour is stable and dark enough for white text", () => {
    expect(monogramColor("keells")).toBe(monogramColor("keells"));
    expect(monogramColor("keells")).toMatch(/^hsl\(\d+ \d+% 30%\)$/);
    expect(hashString("a")).not.toBe(hashString("b"));
  });
});

describe("i18n helpers", () => {
  it("interpolate leaves unknown placeholders alone", () => {
    expect(interpolate("{a} and {b}", { a: 1 })).toBe("1 and {b}");
    expect(interpolate("plain")).toBe("plain");
  });
  it("plural", () => {
    expect(plural(t, "results.count", 1)).toBe("1 offer");
    expect(plural(t, "results.count", 1200)).toBe("1,200 offers");
  });
  it("si/ta fall back to English for untranslated keys", () => {
    const si = createTranslator("si");
    expect(si("offer.checkOfficial")).toBe("Check official offer");
    expect(si("nav.home")).not.toBe("Home");
  });
});

describe("formatColomboDateTime", () => {
  it("shows Sri Lanka time", async () => {
    const { formatColomboDateTime } = await import("@/lib/format");
    expect(formatColomboDateTime("2026-12-02T13:00:00Z")).toBe("2 Dec 2026, 18:30");
  });
});
