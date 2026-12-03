import { describe, expect, it } from "vitest";
import { DataValidationError, isHttpsUrl, isValidIsoDate, merchants, offers, validateData } from "@/data/load";
import { makeOffer, merchants as fixtureMerchants } from "./fixtures";

function issuesFor(rawMerchants: unknown, rawOffers: unknown): string[] {
  try {
    validateData(rawMerchants, rawOffers);
    return [];
  } catch (error) {
    if (error instanceof DataValidationError) return error.issues;
    throw error;
  }
}

describe("shipped data", () => {
  it("is valid, holds only real offers, and every automatic import is marked as real data", () => {
    expect(merchants.length).toBeGreaterThan(0);
    expect(offers.every((o) => !o.isSample)).toBe(true);
    expect(offers.filter((o) => o.id.startsWith("auto-")).every((o) => !o.isSample)).toBe(true);
  });
});

describe("validateData", () => {
  const good = [makeOffer({ id: "one" })];

  it("accepts valid data", () => {
    expect(issuesFor(fixtureMerchants, good)).toEqual([]);
  });

  it("rejects duplicate ids", () => {
    expect(issuesFor(fixtureMerchants, [makeOffer({ id: "dup" }), makeOffer({ id: "dup" })])).toContain('offers: duplicate id "dup"');
    expect(issuesFor([...fixtureMerchants, fixtureMerchants[0]], good)).toContain('merchants: duplicate id "keells"');
  });

  it("rejects unknown references", () => {
    const issues = issuesFor(fixtureMerchants, [
      makeOffer({ id: "x", merchantId: "nobody", bankIds: ["ghost-bank", "keells"], merchantIds: ["missing"] }),
    ]);
    expect(issues).toContain('offer "x": unknown merchantId "nobody"');
    expect(issues).toContain('offer "x": unknown bankId "ghost-bank"');
    expect(issues).toContain('offer "x": bankIds entry "keells" is a supermarket merchant, not a bank');
    expect(issues).toContain('offer "x": unknown merchantIds entry "missing"');
  });

  it("rejects non-https URLs", () => {
    const issues = issuesFor(
      [{ ...fixtureMerchants[0], website: "http://insecure.lk" }, ...fixtureMerchants.slice(1)],
      [makeOffer({ id: "y", sourceUrl: "javascript:alert(1)" })],
    );
    expect(issues.some((i) => i.includes("website") && i.includes("https"))).toBe(true);
    expect(issues.some((i) => i.includes("sourceUrl") && i.includes("https"))).toBe(true);
  });

  it("rejects invalid and reversed dates", () => {
    expect(issuesFor(fixtureMerchants, [makeOffer({ id: "z", validFrom: "2026-02-30" })]).some((i) => i.includes("validFrom"))).toBe(true);
    expect(issuesFor(fixtureMerchants, [makeOffer({ id: "z", lastVerified: "yesterday" })]).some((i) => i.includes("lastVerified"))).toBe(true);
    expect(issuesFor(fixtureMerchants, [makeOffer({ id: "r", validFrom: "2026-12-10", validUntil: "2026-12-01" })])).toContain(
      'offer "r": validUntil (2026-12-01) is before validFrom (2026-12-10)',
    );
  });

  it("checks kind-specific fields and unknown keys", () => {
    const issues = issuesFor(fixtureMerchants, [
      makeOffer({ id: "e", kind: "emi" }),
      makeOffer({ id: "f", kind: "flat" }),
      makeOffer({ id: "p", kind: "percent", discountPercent: undefined }),
      { ...makeOffer({ id: "u" }), unexpected: true },
    ]);
    expect(issues).toContain('offer "e": kind "emi" needs emiMonths');
    expect(issues).toContain('offer "f": kind "flat" needs discountAmountLKR');
    expect(issues).toContain('offer "p": kind "percent" needs discountPercent');
    expect(issues.some((i) => i.startsWith('offers[3] ("u")'))).toBe(true);
  });

  it("rejects non-array input with a clear message", () => {
    expect(issuesFor({}, [])).toEqual(["merchants.json: must be a JSON array"]);
  });

  it("formats a readable error message", () => {
    const error = new DataValidationError(["a", "b"]);
    expect(error.message).toContain("2 problems");
    expect(error.message).toContain("  - a");
  });
});

describe("primitive checks", () => {
  it("isValidIsoDate", () => {
    expect(isValidIsoDate("2028-02-29")).toBe(true);
    expect(isValidIsoDate("2027-02-29")).toBe(false);
    expect(isValidIsoDate("2026-1-1")).toBe(false);
  });
  it("isHttpsUrl", () => {
    expect(isHttpsUrl("https://www.sampath.lk/promotions")).toBe(true);
    expect(isHttpsUrl("http://www.sampath.lk")).toBe(false);
    expect(isHttpsUrl("https://user:pass@evil.lk")).toBe(false);
    expect(isHttpsUrl("not a url")).toBe(false);
  });
});
