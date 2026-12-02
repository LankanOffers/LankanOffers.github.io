import { describe, expect, it } from "vitest";
import {
  addDays,
  colomboDate,
  daysBetween,
  daysUntilEnd,
  isEndingSoon,
  isExpired,
  isStale,
  isValidOn,
  offerStatus,
  weekdayOf,
} from "@/lib/dates";

describe("colomboDate", () => {
  it("uses Asia/Colombo (UTC+05:30), not UTC", () => {
    // 18:29 UTC = 23:59 in Colombo, still the same day
    expect(colomboDate(new Date("2026-12-05T18:29:00Z"))).toBe("2026-12-05");
    // 18:30 UTC = 00:00 the next day in Colombo
    expect(colomboDate(new Date("2026-12-05T18:30:00Z"))).toBe("2026-12-06");
  });
});

describe("date helpers", () => {
  it("weekdayOf", () => {
    expect(weekdayOf("2026-12-05")).toBe("sat");
    expect(weekdayOf("2026-12-07")).toBe("mon");
  });
  it("daysBetween and addDays", () => {
    expect(daysBetween("2026-12-01", "2026-12-08")).toBe(7);
    expect(daysBetween("2026-12-08", "2026-12-01")).toBe(-7);
    expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });
});

describe("offerStatus", () => {
  const offer = { validFrom: "2026-12-01", validUntil: "2026-12-10" };
  it("is active on the first and last day (inclusive)", () => {
    expect(offerStatus(offer, "2026-12-01")).toBe("active");
    expect(offerStatus(offer, "2026-12-10")).toBe("active");
  });
  it("is upcoming before and expired after", () => {
    expect(offerStatus(offer, "2026-11-30")).toBe("upcoming");
    expect(offerStatus(offer, "2026-12-11")).toBe("expired");
    expect(isExpired(offer, "2026-12-11")).toBe(true);
  });
  it("treats null dates as open-ended", () => {
    expect(offerStatus({ validFrom: null, validUntil: null }, "2030-01-01")).toBe("active");
  });
});

describe("isValidOn", () => {
  const weekend = { validFrom: "2026-12-01", validUntil: "2026-12-31", days: ["sat", "sun"] as const };
  it("respects allowed weekdays", () => {
    expect(isValidOn({ ...weekend, days: [...weekend.days] }, "2026-12-05")).toBe(true); // Sat
    expect(isValidOn({ ...weekend, days: [...weekend.days] }, "2026-12-07")).toBe(false); // Mon
  });
  it("is false outside the date range even on an allowed day", () => {
    expect(isValidOn({ ...weekend, days: [...weekend.days] }, "2027-01-02")).toBe(false); // Sat, expired
  });
  it("every day when days is omitted or empty", () => {
    expect(isValidOn({ validFrom: null, validUntil: null }, "2026-12-07")).toBe(true);
    expect(isValidOn({ validFrom: null, validUntil: null, days: [] }, "2026-12-07")).toBe(true);
  });
});

describe("ending soon, stale, days left", () => {
  it("isEndingSoon within 0–7 days", () => {
    expect(isEndingSoon({ validFrom: null, validUntil: "2026-12-09" }, "2026-12-02")).toBe(true);
    expect(isEndingSoon({ validFrom: null, validUntil: "2026-12-02" }, "2026-12-02")).toBe(true);
    expect(isEndingSoon({ validFrom: null, validUntil: "2026-12-10" }, "2026-12-02")).toBe(false);
    expect(isEndingSoon({ validFrom: null, validUntil: "2026-12-01" }, "2026-12-02")).toBe(false);
    expect(isEndingSoon({ validFrom: null, validUntil: null }, "2026-12-02")).toBe(false);
  });
  it("isStale after 14 days", () => {
    expect(isStale({ lastVerified: "2026-11-18" }, "2026-12-02")).toBe(false);
    expect(isStale({ lastVerified: "2026-11-17" }, "2026-12-02")).toBe(true);
  });
  it("daysUntilEnd", () => {
    expect(daysUntilEnd({ validUntil: "2026-12-05" }, "2026-12-02")).toBe(3);
    expect(daysUntilEnd({ validUntil: null }, "2026-12-02")).toBeNull();
  });
});
