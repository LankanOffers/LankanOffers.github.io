import type { Merchant, OfferKind, Weekday } from "../../src/data/types";
import { addDays } from "../../src/lib/dates";
import type { ExtractedOffer, PageInput } from "./extract";
import { findMentions } from "./extract";

/**
 * Free, rule-based offer extraction: no AI, no API key, no limits.
 *
 * It looks for lines that state a discount ("20% off", "LKR 2,000 off",
 * "0% instalments for 24 months", "free delivery", "buy 1 get 1", "5% cashback"),
 * takes the neighbouring lines as context, and pulls out dates, banks, card types,
 * weekdays, minimum spend and caps with regular expressions. The evidence is the
 * exact text it matched, so every result passes the same verification as AI output.
 * It is less thorough than an AI model, so offers it can't read confidently are skipped.
 */

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

const PERCENT_OFF = /(\d{1,2}(?:\.\d{1,2})?)\s?%\s*(?:off|discount|savings?|cash\s?back|rebate)/i;
const UP_TO_PERCENT = /(?:up\s?to|save|enjoy|get)\s+(\d{1,2}(?:\.\d{1,2})?)\s?%/i;
const AMOUNT_OFF = /(?:LKR|Rs\.?)\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.00)?\s*(?:\/-\s*)?(?:off|discount|cash\s?back|savings?)/i;
const EMI = /0\s?%\s*(?:interest|instal+ments?|easy\s+payment|emi|payment\s+plans?)/i;
const MONTHS_N = /(\d{1,2})\s*(?:months?|mths?)/i;
const FREE_DELIVERY = /free\s+(?:home\s+)?(?:delivery|shipping)/i;
const BOGO = /buy\s+(\d|one|two|three)\s+(?:and\s+)?get\s+(\d|one|two)(?:\s+free)?/i;
const CASHBACK = /cash\s?back/i;

const MIN_SPEND = /(?:min(?:imum)?\.?\s+(?:spend|bill|transaction|purchase|order)(?:\s+(?:value|amount|of))?|spend(?:ing)?\s+(?:over|above|more than)|(?:above|over|exceeding|more than)(?=\s*(?:LKR|Rs)))[^\d]{0,15}(?:LKR|Rs\.?)?\s?(\d{1,3}(?:,\d{3})+|\d{3,})/i;
const CAP = /(?:max(?:imum)?|capped\s+at|up\s?to\s+a\s+max(?:imum)?\s+of)\s+(?:discount|savings?|cash\s?back)?\s*(?:of\s+)?(?:LKR|Rs\.?)\s?(\d{1,3}(?:,\d{3})+|\d{3,})/i;

function toNumber(value: string | undefined): number | null {
  if (!value) return null;
  const n = Number(value.replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function iso(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

/** All dates in the text, in order. Numeric dates are read day-first (Sri Lankan style). */
export function findDates(text: string, today: string): string[] {
  const found: { index: number; date: string }[] = [];
  const year = Number(today.slice(0, 4));
  const patterns: [RegExp, (m: RegExpMatchArray) => string | null][] = [
    [/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/g, (m) => iso(Number(m[3]), Number(m[2]), Number(m[1]))],
    [new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}[,.]?\\s+(\\d{4})\\b`, "gi"), (m) => iso(Number(m[3]), MONTHS[m[2]!.slice(0, 3).toLowerCase()]!, Number(m[1]))],
    [new RegExp(`\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "gi"), (m) => iso(Number(m[3]), MONTHS[m[1]!.slice(0, 3).toLowerCase()]!, Number(m[2]))],
    // No year: pick the year that makes the date current or upcoming.
    [new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b(?![,.]?\\s+\\d{4})`, "gi"), (m) => {
      const month = MONTHS[m[2]!.slice(0, 3).toLowerCase()]!;
      const candidate = iso(year, month, Number(m[1]));
      return candidate && candidate < addDays(today, -60) ? iso(year + 1, month, Number(m[1])) : candidate;
    }],
  ];
  for (const [pattern, toIso] of patterns) {
    for (const m of text.matchAll(pattern)) {
      const date = toIso(m);
      if (date && !found.some((f) => f.index === m.index)) found.push({ index: m.index ?? 0, date });
    }
  }
  return found.sort((a, b) => a.index - b.index).map((f) => f.date);
}

const DAY_WORDS: [RegExp, Weekday[]][] = [
  [/\bweekends?\b/i, ["sat", "sun"]],
  [/\bweekdays?\b/i, ["mon", "tue", "wed", "thu", "fri"]],
  [/\bmondays?\b/i, ["mon"]],
  [/\btuesdays?\b/i, ["tue"]],
  [/\bwednesdays?\b/i, ["wed"]],
  [/\bthursdays?\b/i, ["thu"]],
  [/\bfridays?\b/i, ["fri"]],
  [/\bsaturdays?\b/i, ["sat"]],
  [/\bsundays?\b/i, ["sun"]],
];

function findDays(text: string): Weekday[] {
  const days = new Set<Weekday>();
  for (const [pattern, list] of DAY_WORDS) if (pattern.test(text)) list.forEach((d) => days.add(d));
  return [...days];
}

const CATEGORY_WORDS: [RegExp, string][] = [
  [/supermarket|grocer|food\s?city|keells|glomark|arpico|laugfs/i, "groceries"],
  [/dining|restaurant|food|pizza|kfc|cafe|delivery/i, "food"],
  [/fuel|petrol|diesel/i, "fuel"],
  [/hotel|travel|holiday|air(?:line|fare)|resort/i, "travel"],
  [/electronic|mobile|phone|laptop|tv|television|appliance/i, "electronics"],
  [/fashion|clothing|apparel|shoes|jewell?ery/i, "fashion"],
  [/hospital|pharmacy|health|medical/i, "health"],
];

function guessCategory(text: string, merchant: Merchant): string {
  if (merchant.type !== "bank" && merchant.categories[0]) return merchant.categories[0];
  for (const [pattern, category] of CATEGORY_WORDS) if (pattern.test(text)) return category;
  return "other";
}

function shorten(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max / 2))}…`;
}

const WORD_NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3 };

interface Detected {
  kind: OfferKind;
  percent: number | null;
  amount: number | null;
  months: number | null;
}

function detect(line: string): Detected | null {
  const emi = EMI.exec(line);
  if (emi) return { kind: "emi", percent: null, amount: null, months: toNumber(MONTHS_N.exec(line)?.[1]) };
  const pct = PERCENT_OFF.exec(line) ?? UP_TO_PERCENT.exec(line);
  if (pct) {
    const value = Number(pct[1]);
    // 3.33% or 4.35% are worked out from prices (catalogue labels), not advertised promotions.
    const advertised = /^\d+(?:\.5)?$/.test(pct[1]!);
    const strongWording = PERCENT_OFF.test(line) || CASHBACK.test(line) || /cards?\b/i.test(line);
    if (value > 0 && value <= 100 && advertised && strongWording) {
      return { kind: CASHBACK.test(line) ? "cashback" : "percent", percent: value, amount: null, months: null };
    }
  }
  const amount = AMOUNT_OFF.exec(line);
  if (amount) return { kind: CASHBACK.test(line) ? "cashback" : "flat", percent: null, amount: toNumber(amount[1]), months: null };
  const bogo = BOGO.exec(line);
  if (bogo) {
    const buy = WORD_NUMBERS[bogo[1]!.toLowerCase()] ?? Number(bogo[1]);
    if (buy > 0) return { kind: "bogo", percent: null, amount: null, months: null };
  }
  if (FREE_DELIVERY.test(line)) return { kind: "free_delivery", percent: null, amount: null, months: null };
  return null;
}

const MAX_OFFERS_PER_PAGE = 25;

/**
 * Bump when the rules change, so pages read with older rules are read again
 * (otherwise unchanged pages keep the offers the old rules produced).
 */
export const RULES_ID = "rules@2";

const PRICE = /(?:Rs\.?|LKR|US\$|USD)\s?\d[\d,]*(?:\.\d+)?/gi;

/** Product catalogues show many prices; their "% off" labels are price tags, not promotions. */
export function looksLikeProductList(lines: readonly string[]): boolean {
  const priceLines = lines.filter((l) => (l.match(PRICE) ?? []).length > 0 && l.length < 60).length;
  return priceLines >= 8 && priceLines / Math.max(lines.length, 1) > 0.12;
}

const GENERIC_TITLE = /^(?:view|see|read|learn|shop|click|discover|explore|find|more|details|terms|conditions|t&cs?|only|offers?|promotions?|deals?|discount(?:s| range)?|sale|up\s?to\b|valid|applicable|available|enjoy|get|save|from|starting)\b/i;

/** A title a person would recognise as an offer name, not a price, button or sentence fragment. */
export function isGoodTitle(title: string): boolean {
  const t = title.trim();
  if (t.length < 10 || t.length > 90) return false;
  if (t.split(/\s+/).length < 2) return false;
  if ((t.match(/\p{L}/gu) ?? []).length < 8) return false;
  if (/^[\p{Ll}]/u.test(t)) return false; // starts mid-sentence
  if (GENERIC_TITLE.test(t)) return false;
  if (/terms\s*(?:and|&)\s*conditions/i.test(t)) return false;
  const withoutPrices = t.replace(PRICE, "").replace(/[\d%.,\s-]/g, "");
  return withoutPrices.length >= 8;
}

export function extractWithRules({ merchant, text, today }: PageInput, merchants: readonly Merchant[]): ExtractedOffer[] {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  if (looksLikeProductList(lines)) return [];
  const offers: ExtractedOffer[] = [];
  const titles = new Set<string>();

  for (let i = 0; i < lines.length && offers.length < MAX_OFFERS_PER_PAGE; i++) {
    const line = lines[i]!;
    if (line.length > 400) continue; // long legal paragraphs are not offer headlines
    const found = detect(line);
    if (!found) continue;

    const prev = lines[i - 1];
    const next = lines[i + 1];
    const titleLine = prev && prev.length <= 90 && !detect(prev) && !/^(?:home|menu|offers?|promotions?)$/i.test(prev) ? prev : undefined;
    const context = [titleLine, line, next && next.length <= 300 && !detect(next) ? next : undefined].filter(Boolean) as string[];
    const block = context.join(" ");

    const dates = findDates(block, today);
    const startsWord = /\b(?:from|starting|starts|commencing)\b/i.test(block);
    const validFrom = dates.length >= 2 || (dates.length === 1 && startsWord && !/until|till|upto|up to|valid to|ends?|expir/i.test(block)) ? dates[0]! : null;
    const validUntil = dates.length >= 2 ? dates[1]! : dates.length === 1 && !validFrom ? dates[0]! : null;

    const title = shorten(titleLine && isGoodTitle(titleLine) ? titleLine : line, 80);
    if (!isGoodTitle(title)) continue;
    const key = `${title.toLowerCase()}|${validUntil ?? ""}`;
    if (titles.has(key)) continue;
    titles.add(key);

    const cardTypes = [/credit\s+cards?/i.test(block) ? "credit" : null, /debit\s+cards?/i.test(block) ? "debit" : null].filter(Boolean) as ("credit" | "debit")[];
    const channel = [
      /online|website|web\s?site|e-?commerce/i.test(block) ? "online" : null,
      /\bapp\b|mobile\s+app/i.test(block) ? "app" : null,
      /in[-\s]?store|outlets?|branches|showrooms?/i.test(block) ? "in_store" : null,
    ].filter(Boolean) as ("online" | "in_store" | "app")[];

    const banks = findMentions(block, merchants, "bank");
    const shops = merchant.type === "bank" ? findMentions(block, merchants, "shop") : [];
    const minSpend = toNumber(MIN_SPEND.exec(block)?.[1]);
    // Without a date, a card, a partner or a minimum spend, a matched line is usually a banner
    // fragment ("Up to 60%"), not an offer a shopper can act on.
    if (dates.length === 0 && banks.length === 0 && cardTypes.length === 0 && shops.length === 0 && minSpend === null) continue;

    offers.push({
      title,
      description: shorten(titleLine ? line : block, 280),
      kind: found.kind,
      discountPercent: found.percent,
      discountAmountLKR: found.amount,
      emiMonths: found.months,
      minSpendLKR: minSpend,
      maxDiscountLKR: toNumber(CAP.exec(block)?.[1]),
      banks: banks.map((id) => merchants.find((m) => m.id === id)!.name),
      merchants: shops.map((id) => merchants.find((m) => m.id === id)!.name),
      cardTypes,
      days: findDays(block),
      channel,
      category: guessCategory(block, merchant),
      validFrom,
      validUntil,
      terms: null,
      // The matched lines themselves: always present on the page, so verification can confirm them.
      evidence: titleLine && found.kind !== "free_delivery" && found.kind !== "bogo" ? line : block,
    });
  }
  return offers;
}


/**
 * Rules for a page that describes ONE offer (an offer's own page, linked from a
 * listing). `chrome` holds lines also found on the listing page (navigation, footer),
 * which are ignored. Returns at most one offer.
 */
export function extractDetailWithRules(
  { merchant, text, today }: PageInput,
  merchants: readonly Merchant[],
  chrome: ReadonlySet<string>,
): ExtractedOffer[] {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !chrome.has(l));
  if (lines.length === 0 || looksLikeProductList(lines)) return [];

  const index = lines.findIndex((l) => l.length <= 400 && detect(l) !== null);
  if (index === -1) return [];
  const line = lines[index]!;
  const found = detect(line)!;

  const headings = lines.filter((l) => l.startsWith("## ")).map((l) => l.slice(3).trim());
  const titleSource =
    headings.find(isGoodTitle) ?? lines.slice(0, index).reverse().find((l) => l.length <= 90 && isGoodTitle(l)) ?? line;
  const title = shorten(titleSource.replace(/^##\s*/, ""), 80);
  if (!isGoodTitle(title)) return [];

  const window = lines.slice(Math.max(0, index - 4), index + 16).join(" ");
  const context = `${title} ${window}`;
  const dates = findDates(window, today);
  const startsWord = /\b(?:from|starting|starts|commencing)\b/i.test(window);
  const validFrom = dates.length >= 2 || (dates.length === 1 && startsWord && !/until|till|upto|up to|valid to|ends?|expir/i.test(window)) ? dates[0]! : null;
  const validUntil = dates.length >= 2 ? dates[1]! : dates.length === 1 && !validFrom ? dates[0]! : null;

  const banks = findMentions(context, merchants, "bank");
  const shops = merchant.type === "bank" ? findMentions(context, merchants, "shop") : [];
  const cardTypes = [/credit\s+cards?/i.test(window) ? "credit" : null, /debit\s+cards?/i.test(window) ? "debit" : null].filter(Boolean) as ("credit" | "debit")[];
  const channel = [
    /online|website|web\s?site|e-?commerce/i.test(window) ? "online" : null,
    /\bapp\b|mobile\s+app/i.test(window) ? "app" : null,
    /in[-\s]?store|outlets?|branches|showrooms?/i.test(window) ? "in_store" : null,
  ].filter(Boolean) as ("online" | "in_store" | "app")[];
  const minSpend = toNumber(MIN_SPEND.exec(window)?.[1]);
  // On a bank's own offer page, its cards are implied.
  if (merchant.type !== "bank" && dates.length === 0 && banks.length === 0 && cardTypes.length === 0 && minSpend === null) return [];

  return [
    {
      title,
      description: shorten(line, 280),
      kind: found.kind,
      discountPercent: found.percent,
      discountAmountLKR: found.amount,
      emiMonths: found.months,
      minSpendLKR: minSpend,
      maxDiscountLKR: toNumber(CAP.exec(window)?.[1]),
      banks: banks.map((id) => merchants.find((m) => m.id === id)!.name),
      merchants: shops.map((id) => merchants.find((m) => m.id === id)!.name),
      cardTypes,
      days: findDays(window),
      channel,
      category: guessCategory(context, merchant),
      validFrom,
      validUntil,
      terms: null,
      evidence: line,
    },
  ];
}
