import { describe, expect, it } from "vitest";
import { DEFAULT_FILTERS, type FilterState } from "@/lib/filter";
import { decodeFilters, encodeFilters, readOfferParam, toSearchString } from "@/lib/url-state";

const full: FilterState = {
  q: "pizza & más",
  type: "food",
  merchants: ["pizza-hut", "kfc"],
  banks: ["hnb", "sampath"],
  categories: ["food"],
  kinds: ["percent", "bogo"],
  channels: ["app", "online"],
  validToday: true,
  endingSoon: true,
  showExpired: true,
  myCards: true,
  sort: "discount",
};

describe("url-state", () => {
  it("round-trips the full filter state", () => {
    expect(decodeFilters(encodeFilters(full))).toEqual(full);
    expect(decodeFilters(toSearchString(full))).toEqual(full);
  });

  it("encodes the default state as an empty query string", () => {
    expect(toSearchString(DEFAULT_FILTERS)).toBe("");
    expect(decodeFilters("")).toEqual(DEFAULT_FILTERS);
  });

  it("produces short, readable links", () => {
    expect(toSearchString({ ...DEFAULT_FILTERS, type: "food", banks: ["hnb", "sampath"], validToday: true })).toBe(
      "?type=food&b=hnb,sampath&today=1",
    );
  });

  it("includes and reads the open offer id", () => {
    const s = toSearchString(DEFAULT_FILTERS, "keells-weekend-2026");
    expect(s).toBe("?offer=keells-weekend-2026");
    expect(readOfferParam(s)).toBe("keells-weekend-2026");
    expect(readOfferParam("?offer=<script>")).toBeNull();
    expect(toSearchString(DEFAULT_FILTERS, "Bad Id")).toBe("");
  });

  it("ignores junk and unknown values", () => {
    const decoded = decodeFilters("?type=cars&sort=random&kind=percent,nope&ch=app,fax&b=hnb,BAD!,hnb&today=yes&expired=true");
    expect(decoded.type).toBe("all");
    expect(decoded.sort).toBe("ending");
    expect(decoded.kinds).toEqual(["percent"]);
    expect(decoded.channels).toEqual(["app"]);
    expect(decoded.banks).toEqual(["hnb"]);
    expect(decoded.validToday).toBe(false);
    expect(decoded.showExpired).toBe(true);
  });

  it("caps the search length", () => {
    expect(decodeFilters(`?q=${"a".repeat(500)}`).q).toHaveLength(100);
  });

  it("accepts URLSearchParams input", () => {
    expect(decodeFilters(new URLSearchParams("q=tea")).q).toBe("tea");
    expect(readOfferParam(new URLSearchParams("offer=abc"))).toBe("abc");
  });
});
