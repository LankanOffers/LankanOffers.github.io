import { describe, expect, it } from "vitest";
import { parseDisallows } from "../scripts/refresh/http";
import { mergeOffers } from "../scripts/refresh/run";
import { exampleFixtureAdapter } from "../scripts/refresh/adapters/example-fixture";
import { validateData } from "@/data/validate";
import merchantsJson from "@/data/merchants.json";
import { makeOffer } from "./fixtures";

describe("refresh scaffold", () => {
  it("parses robots.txt disallow rules for * and our bot", () => {
    const robots = `
User-agent: Googlebot
Disallow: /only-google

User-agent: *
Disallow: /checkout
Allow: /promotions

User-agent: LankaOffersBot
Disallow: /api # comment
`;
    expect(parseDisallows(robots)).toEqual(["/checkout", "/api"]);
  });

  it("mergeOffers upserts by id", () => {
    const a = makeOffer({ id: "a" });
    const b = makeOffer({ id: "b" });
    const { merged, added, updated } = mergeOffers([a, b], [{ ...b, title: "New" }, makeOffer({ id: "c" })]);
    expect(merged.map((o) => o.id)).toEqual(["a", "b", "c"]);
    expect(merged[1]?.title).toBe("New");
    expect({ added, updated }).toEqual({ added: 1, updated: 1 });
  });

  it("the example adapter produces offers that pass validation", async () => {
    const offers = await exampleFixtureAdapter.fetchOffers();
    expect(offers.length).toBeGreaterThan(0);
    expect(() => validateData(merchantsJson, offers)).not.toThrow();
    expect(exampleFixtureAdapter.enabled).toBe(false);
  });
});
