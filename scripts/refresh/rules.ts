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
    [/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m) => iso(Number(m[1]), Number(m[2]), Number(m[3]))],
    [/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/g, (m) => iso(Number(m[3]), Number(m[2]), Number(m[1]))],
    [new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}[,.]?\\s+(\\d{4})\\b`, "gi"), (m) => iso(Number(m[3]), MONTHS[m[2]!.slice(0, 3).toLowerCase()]!, Number(m[1]))],
    [new RegExp(`\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "gi"), (m) => iso(Number(m[3]), MONTHS[m[1]!.slice(0, 3).toLowerCase()]!, Number(m[2]))],
    // "03rd to 31st December 2026", "13th & 27th December 2026": the first day shares the month and year.
    // "02nd, 06th, 09th & 30th December 2026" likewise.
    [new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*(?:,|&|and|-|–|to|until|till)\\s*\\d{1,2}(?:st|nd|rd|th)?)+\\s+(?:of\\s+)?${MONTH}[,.]?\\s+(\\d{4})\\b`, "gi"), (m) => iso(Number(m[3]), MONTHS[m[2]!.slice(0, 3).toLowerCase()]!, Number(m[1]))],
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

function findDatesWithIndex(text: string, today: string): { index: number; date: string }[] {
  // Re-run findDates on growing prefixes would be slow; instead locate each date's first textual match.
  const dates = findDates(text, today);
  const result: { index: number; date: string }[] = [];
  let from = 0;
  for (const date of dates) {
    const [y, m, d] = date.split("-").map(Number) as [number, number, number];
    const re = new RegExp(`\\b0?${d}(?:st|nd|rd|th)?\\b|\\b0?${d}[/.-]0?${m}[/.-](?:${y}|${y % 100})\\b`, "g");
    re.lastIndex = from;
    const hit = re.exec(text);
    const index = hit ? hit.index : from;
    result.push({ index, date });
    from = index + 1;
  }
  return result;
}

const UNTIL_BEFORE = /(?:\bto|\buntil|\btill|\bupto|\bup\s+to|\bthrough|\bbefore|\bends?|\bending|\bexpir\w*|\bvalid\s+(?:till|until|to|through))\W*$/i;
const FROM_BEFORE = /(?:\bfrom|\bstarting|\bstarts?|\bcommencing|\beffective)\W*$/i;

/** Start and end of an offer from the dates in its text. */
export function dateRange(text: string, today: string): { validFrom: string | null; validUntil: string | null; count: number } {
  const all = findDatesWithIndex(text, today);
  const dates = all.filter((d, i) => all.findIndex((x) => x.date === d.date) === i);
  if (dates.length === 0) return { validFrom: null, validUntil: null, count: 0 };
  if (dates.length >= 2) {
    const sorted = [...dates].sort((a, b) => a.date.localeCompare(b.date));
    return { validFrom: sorted[0]!.date, validUntil: sorted.at(-1)!.date, count: dates.length };
  }
  const only = dates[0]!;
  const before = text.slice(Math.max(0, only.index - 25), only.index);
  if (UNTIL_BEFORE.test(before)) return { validFrom: null, validUntil: only.date, count: 1 };
  if (FROM_BEFORE.test(before)) return { validFrom: only.date, validUntil: null, count: 1 };
  return { validFrom: null, validUntil: only.date, count: 1 };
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
  // Interest, returns and rates are banking products, not discounts.
  if (/\binterest\b|\bp\.?\s?a\.?(?=\s|$)|per\s+annum|\bAER\b|dividend|\byield|returns?\s+(?:of|up\s?to)|fixed\s+deposit|\bFDs?\b/i.test(line)) return null;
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

const MAX_OFFERS_PER_PAGE = 120; // bank listings (HNB, Sampath) carry 50+ real offers

/**
 * Bump when the rules change, so pages read with older rules are read again
 * (otherwise unchanged pages keep the offers the old rules produced).
 */
export const RULES_ID = "rules@8";

const PRICE = /(?:Rs\.?|LKR|US\$|USD)\s?\d[\d,]*(?:\.\d+)?/gi;

/** Product catalogues show many prices; their "% off" labels are price tags, not promotions. */
export function looksLikeProductList(lines: readonly string[]): boolean {
  const priceLines = lines.filter((l) => (l.match(PRICE) ?? []).length > 0 && l.length < 60).length;
  return priceLines >= 8 && priceLines / Math.max(lines.length, 1) > 0.12;
}

const GENERIC_TITLE = /^(?:apply|register|sign\s+up|subscribe|view|see|read|learn|shop|click|discover|explore|find|more|details|terms|conditions|t&cs?|only|offers?|promotions?|deals?|discount(?:s| range)?|sale|up\s?to\b|valid|applicable|available|enjoy|get|save|from|starting)\b/i;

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

/** "## SOFTLOGIC BRANDS" → "Softlogic Brands"; drops heading markers and template leftovers. */
export function cleanName(raw: string): string {
  const text = raw
    .replace(/^#+\s*/, "")
    .replace(/[^\s]*\}\}["']?>?/g, "")
    .replace(/[\s.…:–-]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
  return text
    .replace(/,(?=\S)/g, ", ")
    .replace(/\p{Lu}{4,}/gu, (w) => w.charAt(0) + w.slice(1).toLowerCase());
}

/** Headings that describe a page or section, not one offer ("Credit Card Offers", "Related Promotions"). */
const CATEGORY_NAME = /^(?:supermarkets?|category|categories|travel(?:\s+(?:and|&)\s+leisure)?|leisure|dining|restaurants?|hotels?(?:\s+(?:and|&)\s+resorts?)?|resorts?|fashion|clothing|apparel|electronics?|appliances|lifestyle|health(?:care)?|wellness|education|fuel|groceries|grocery|jewell?ery|automobiles?|automotive|online|e-?commerce|others?|general|miscellaneous|insurance|utilities|entertainment|shopping|furniture|home\s+(?:and|&)\s+living|hospitals?|airlines?|travel\s+agents?|merchants?|partners?|outlets?|brands?|stores?|shops?|participating\s+\w+)$/i;

/** Reservation/phone lines, "Place, Sri Lanka" lines and bare category words aren't offer names. */
export function isNotAName(name: string): boolean {
  return (
    CATEGORY_NAME.test(name.trim()) ||
    /,\s*sri\s+lanka\.?$/i.test(name) ||
    /^colombo\s*0?\d{1,2}$/i.test(name.trim()) || // postal districts ("Colombo 07")
    // Fragments cut from a sentence: unbalanced brackets ("Weekday Discounts (Sun", "Filters)").
    (name.match(/\(/g) ?? []).length !== (name.match(/\)/g) ?? []).length ||
    // A list of towns ("Wattala, Galle, Kotte, Kandy") is where, not who.
    /^(?:\p{Lu}\p{Ll}+,\s*){2,}(?:and\s+)?\p{Lu}\p{Ll}+$/u.test(name.trim()) ||
    /^(?:weekdays?|weekends?|repairs?|services?|sitewide)$/i.test(name.trim()) ||
    /^(?:anything|everything)\b/i.test(name.trim()) ||
    /\b(?:sitewide|minute\s+deals?)\b/i.test(name) ||
    /\b(?:cash\s+advances?|balance\s+transfers?|loans?|leasing|fixed\s+deposits?|accounts?|payments?|annual\s+fees?|joining\s+fees?|card\s+fees?|remittances?|banking|cash\s+recycler|machines?|installment\s+plans?|instalment\s+plans?)\b/i.test(name) ||
    /\bcard\s+(?:offers?|promotions?)\b/i.test(name) ||
    /\b(?:reservations?|inquir(?:y|ies)|enquir(?:y|ies)|hotline|call\s+us|contact|tel|phone|whatsapp)\b/i.test(name) ||
    (name.match(/\d/g) ?? []).length >= 5 ||
    // A percentage in the name means it is a headline, not the name of a shop or place.
    /\d\s?%/.test(name) ||
    // Card products and their benefits ("Rewards Visa Signature Credit Card"), not shop offers.
    /\b(?:credit|debit|prepaid)\s+cards?\b|\bmastercard\b|\bvisa\s+(?:signature|infinite|platinum|gold|classic|card)\b|\bamex\b|\bamerican\s+express\b|\bcards?$/i.test(name) ||
    // Navigation words.
    /^(?:menu|home|homepage|home\s+page|blogs?|news|gallery|about(?:\s+us)?|events?|careers|rooms?(?:\s+(?:&|and)\s+suites)?|dining|facilities|location|book\s+now|privacy(?:\s+policy)?|cookie\s+policy|terms(?:\s+(?:&|and)\s+conditions)?|meal\s+plan(?:\s+room\s+only)?|room\s+only|navigation|main\s+menu|back|next|previous|close|search|earn|save|redeem|information|more\s+information|overview|highlights?(?:\s+links)?|downloads?(?:\s+(?:&|and)\s+notices)?|notices|quick\s+links|useful\s+links)$/i.test(name.trim()) ||
    /\b(?:savings|deposit)\s+promotions?\b/i.test(name) ||
    // Field labels on offer pages ("Eligible Card Categories", "Promotion Period", "Partner", "Location").
    /^(?:partner|location|address|promotion\s+(?:period|details)|offer\s+(?:period|details)|validity|valid\s+period|eligible\s+cards?(?:\s+categories)?|card\s+categories|reservations?(?:\s+(?:numbers?|email))?|discount\s+breakdown|what\s+is\s+it\??|how\s+to\s+(?:redeem|avail)|who\s+can\s+apply|eligibility)$/i.test(name.trim())
  );
}

export function isGenericHeading(name: string): boolean {
  return (
    isNotAName(name) ||
    GENERIC_TITLE.test(name) ||
    /\b(?:offers|promotions|deals|discounts|privileges|plans|schemes|facilities|benefits|features)\W*(?:\p{Script=Sinhala}+|\p{Script=Tamil}+)?\W*$/iu.test(name) ||
    /^(?:related|latest|other|more|featured|special|all|our|today'?s?|current|new)\b/i.test(name) ||
    /^(?:packages?|terms|conditions|how to|note|important|eligibility|details?)\b/i.test(name) ||
    // Page widgets: feedback forms, newsletters, social links, downloads, sign-in.
    /\b(?:feedback|subscribe|newsletter|follow\s+us|share\s+(?:this|your)|download|log\s?in|sign\s+(?:in|up)|get\s+in\s+touch|quick\s+links)\b/i.test(name)
  );
}

/** Looks like the name of a shop, hotel or brand ("Singer Mega", "Hotel Galadari"), not a sentence or a price. */
export function isNameLike(raw: string): boolean {
  const name = cleanName(raw);
  // A shop's web address is a fine name ("www.buyabans.com").
  if (/^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|lk|net|org)$/i.test(name)) return true;
  if (name.length < 3 || name.length > 60) return false;
  if (/[.!?]$/.test(raw.trim()) || /:/.test(name) || /^\d|^(?:LKR|Rs|US\$)/i.test(name)) return false;
  if (findDates(name, "2026-01-01").length > 0 || detect(name)) return false;
  if (isGenericHeading(name)) return false;
  const words = name.split(" ").filter((w) => /\p{L}/u.test(w));
  if (words.length === 0 || words.length > 7) return false;
  const small = /^(?:and|of|the|at|by|for|in|on|&|de|la|du)$/i;
  const capitalised = words.filter((w) => small.test(w) || /^[\p{Lu}\d]/u.test(w)).length;
  return capitalised / words.length >= 0.75;
}

function valueText(found: Detected): string {
  switch (found.kind) {
    case "percent":
      return `${found.percent}% off`;
    case "cashback":
      return found.percent !== null ? `${found.percent}% cashback` : `LKR ${found.amount?.toLocaleString("en-US")} cashback`;
    case "flat":
      return `LKR ${found.amount?.toLocaleString("en-US")} off`;
    case "emi":
      return found.months ? `0% instalments up to ${found.months} months` : "0% instalments";
    case "bogo":
      return "buy one get one";
    case "free_delivery":
      return "free delivery";
    default:
      return "special offer";
  }
}

/** "Galis" + 20% → "Galis – 20% off" (names alone don't say what the offer is). */
function composeTitle(name: string, found: Detected): string {
  const value = valueText(found);
  return name.toLowerCase().includes(value.split(" ")[0]!.toLowerCase()) ? name : `${name} – ${value}`;
}

/** "For all Sampath Mastercard…", "Valid for HNB Credit Cards", "Cardholders…". */
const ELIGIBILITY = /^(?:for\s+(?:all|selected|sampath|hnb|the)\b|valid\s+(?:for|on|with)\b|exclusive(?:ly)?\s+for\b|.*\bcard\s?(?:holders?|members?)\b)/i;

/** An offer stated entirely in a heading: "Up to 50% off … at Ashadi Jewellers" (+ "Valid Until 2026-12-31"). */
function headlineOffer(heading: string, after: string[], merchant: Merchant, merchants: readonly Merchant[], today: string): ExtractedOffer | null {
  const text = heading.replace(/^##\s*/, "");
  const found = detect(text);
  if (!found) return null;
  const at = /\bat\s+([^,;|]+?)\s*$/i.exec(text);
  if (!at) return null;
  const name = cleanName(at[1]!);
  // "New Jayalalitha Jewellers" is a shop; "New Offers" is not (isGenericHeading rejects both).
  if (name.length < 3 || isNotAName(name) || (isGenericHeading(name) && !/^New\s+\p{Lu}\p{Ll}+\s+\p{Lu}/u.test(name))) return null;
  const title = shorten(composeTitle(name, found), 80);
  if (!isGoodTitle(title)) return null;
  const extra = after.filter((l) => !detect(l) && l.length < 120).map((l) => l.replace(/^##\s*/, ""));
  const block = [text, ...extra].join(" ");
  const { validFrom, validUntil } = dateRange(block, today);
  return {
    title,
    description: shorten(text, 280),
    kind: found.kind,
    discountPercent: found.percent,
    discountAmountLKR: found.amount,
    emiMonths: found.months,
    minSpendLKR: toNumber(MIN_SPEND.exec(block)?.[1]),
    maxDiscountLKR: toNumber(CAP.exec(block)?.[1]),
    banks: [],
    merchants: merchant.type === "bank" ? findMentions(name, merchants, "shop").map((id) => merchants.find((m) => m.id === id)!.name) : [],
    cardTypes: [/credit/i.test(block) ? "credit" : null, /debit/i.test(block) ? "debit" : null].filter(Boolean) as ("credit" | "debit")[],
    days: findDays(block),
    channel: [],
    category: guessCategory(`${name} ${block}`, merchant),
    validFrom,
    validUntil,
    terms: null,
    evidence: heading,
  };
}

export function extractWithRules({ merchant, text, today }: PageInput, merchants: readonly Merchant[]): ExtractedOffer[] {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  if (looksLikeProductList(lines)) return [];
  const offers: ExtractedOffer[] = [];
  const keys = new Set<string>();
  /** Sections (by heading line index) that already produced an offer from their heading. */
  const usedSections = new Set<number>();

  for (let i = 0; i < lines.length && offers.length < MAX_OFFERS_PER_PAGE; i++) {
    const line = lines[i]!;
    if (line.length > 400) continue; // long legal text
    // Headlines that carry the whole offer: "## Up to 12 months 0% installments at Abdeen Jewellers".
    if (line.startsWith("## ")) {
      const headline = headlineOffer(line, lines.slice(i + 1, i + 3), merchant, merchants, today);
      if (headline && !keys.has(headline.title.toLowerCase())) {
        keys.add(headline.title.toLowerCase());
        offers.push(headline);
      }
      continue;
    }
    // A value badge on its own ("25% OFF*"): the offer's own line follows.
    // (Except in the card layout, where the badge is followed by the name and who it's for.)
    const cardLayout =
      !!lines[i + 1] && !lines[i + 1]!.startsWith("## ") && isNameLike(lines[i + 1]!) && ELIGIBILITY.test(lines[i + 2] ?? "") && !detect(lines[i + 2] ?? "");
    if (!cardLayout && /^\s*(?:up\s?to\s+)?\d+(?:\.\d+)?\s?%\s*(?:off|cash\s?back|discount)?\s*\*?\s*$/i.test(line)) continue;
    const found = detect(line);
    if (!found) continue;

    // The section this line belongs to: the nearest heading above it.
    let section = -1;
    for (let j = i - 1; j >= 0; j--) {
      if (lines[j]!.startsWith("## ")) {
        section = j;
        break;
      }
    }
    // Title: a name right above the line (a named item in a list), else the section heading if it
    // is close and names something. Once a section produced an offer, its other discount lines
    // without their own name are details (package prices, terms), not new offers.
    const prev = lines[i - 1];
    let name: string | null = null;
    const isPublisher = (n: string) => findMentions(n, [merchant], merchant.type === "bank" ? "bank" : "shop").length > 0 && n.split(" ").length <= 2;
    const next1 = lines[i + 1];
    const next2 = lines[i + 2] ?? "";
    if (prev && !detect(prev) && isNameLike(prev) && !isPublisher(cleanName(prev)) && !ELIGIBILITY.test(prev)) {
      name = cleanName(prev);
    } else if (next1 && !next1.startsWith("## ") && !detect(next1) && isNameLike(next1) && !isPublisher(cleanName(next1)) && ELIGIBILITY.test(next2) && !detect(next2)) {
      // Card layout: value, then name, then who it's for ("20% Discount / Burger King / For all Sampath…").
      name = cleanName(next1);
    } else if (section >= 0 && i - section <= 12 && !usedSections.has(section)) {
      const heading = cleanName(lines[section]!);
      if (heading.length >= 3 && !isGenericHeading(heading) && !detect(heading) && !isPublisher(heading)) name = heading;
    }
    if (!name && merchant.type === "bank") {
      // "0% instalments at Singer showrooms…": the one shop named in the line is the offer's subject.
      const inLine = findMentions(line, merchants, "shop");
      if (inLine.length === 1) name = merchants.find((m) => m.id === inLine[0])!.name;
    }
    if (!name) continue;
    if (section >= 0) usedSections.add(section);

    const next = lines[i + 1];
    const isButton = (l: string) => l.length < 30 && /^(?:read|learn|view|see|find\s+out|click|book|shop|apply|more|details|know)\b/i.test(l);
    const block = [line, next && next.length <= 300 && !detect(next) && !next.startsWith("## ") && !isButton(next) ? next : undefined]
      .filter(Boolean)
      .join(" ");
    const { validFrom, validUntil, count: dateCount } = dateRange(block, today);
    const dates = { length: dateCount };

    const title = shorten(composeTitle(name, found), 80);
    if (!isGoodTitle(title)) continue;
    const key = `${title.toLowerCase()}|${validUntil ?? ""}`;
    if (keys.has(key)) continue;
    keys.add(key);

    const context = `${name} ${block}`;
    const cardTypes = [/credit\s+(?:&\s*debit\s+)?cards?|credit\s*\/\s*debit/i.test(block) ? "credit" : null, /debit\s+cards?|credit\s*(?:&|and|\/)\s*debit/i.test(block) ? "debit" : null].filter(Boolean) as ("credit" | "debit")[];
    const channel = [
      /online|website|web\s?site|e-?commerce/i.test(block) ? "online" : null,
      /\bapp\b|mobile\s+app/i.test(block) ? "app" : null,
      /in[-\s]?store|outlets?|branches|showrooms?/i.test(block) ? "in_store" : null,
    ].filter(Boolean) as ("online" | "in_store" | "app")[];
    // On a bank's own page, its own cards are the offer (acceptExtracted adds it); other banks named nearby are noise.
    const banks = merchant.type === "bank" ? [] : findMentions(context, merchants, "bank");
    // Where the offer applies: only shops named in the offer's own name (text around it often lists other brands).
    let shops = merchant.type === "bank" ? findMentions(name, merchants, "shop") : [];
    if (merchant.type === "bank" && shops.length === 0) {
      const inLine = findMentions(line, merchants, "shop");
      if (inLine.length === 1) shops = inLine; // one clearly named partner; several = a list of brands
    }
    const minSpend = toNumber(MIN_SPEND.exec(block)?.[1]);
    // A shop's own page needs something concrete; on a bank's page the bank's cards are implied.
    if (merchant.type !== "bank" && dates.length === 0 && banks.length === 0 && cardTypes.length === 0 && shops.length === 0 && minSpend === null) continue;

    offers.push({
      title,
      description: shorten(block.replace(/\s*(?:\.\.\.|…)\s*$/, "").replace(/\s*(?:\.\.\.|…)\s+/g, ". "), 280),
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
      category: guessCategory(context, merchant),
      validFrom,
      validUntil,
      terms: null,
      // The matched line itself: always on the page, so verification can confirm it.
      evidence: line,
    });
  }
  return offers;
}

/**
 * Rules for a page that describes ONE offer (an offer's own page, linked from a
 * listing). `chrome` holds lines also found on the listing page (navigation, footer),
 * which are ignored. Returns at most one offer.
 */
/** Lines of `page` without the leading and trailing lines it shares, in order, with `listing`. */
export function stripSharedFrame(page: readonly string[], listing: readonly string[]): string[] {
  let start = 0;
  while (start < page.length && start < listing.length && page[start] === listing[start]) start++;
  let end = 0;
  while (end < page.length - start && end < listing.length - start && page[page.length - 1 - end] === listing[listing.length - 1 - end]) end++;
  return page.slice(start, page.length - end);
}

export function extractDetailWithRules(
  { merchant, text, today }: PageInput,
  merchants: readonly Merchant[],
  chrome: ReadonlySet<string> | readonly string[],
): ExtractedOffer[] {
  const all = text.split("\n").map((l) => l.trim()).filter(Boolean);
  // Given the listing page's lines in order: drop only the start and end both pages share (menus,
  // footer). Lines repeated elsewhere (the listing's card for this very offer) stay.
  // Given a set: drop every shared line except headings.
  const lines = Array.isArray(chrome) ? stripSharedFrame(all, chrome as readonly string[]) : all.filter((l) => l.startsWith("## ") || !(chrome as ReadonlySet<string>).has(l));
  if (lines.length === 0 || looksLikeProductList(lines)) return [];

  const index = lines.findIndex((l) => l.length <= 400 && detect(l) !== null);
  if (index === -1) return [];
  const line = lines[index]!;
  const found = detect(line)!;

  const isPublisher = (n: string) => findMentions(n, [merchant], merchant.type === "bank" ? "bank" : "shop").length > 0 && n.split(" ").length <= 2;
  const goodHeading = (h: string) => h.length >= 3 && !isGenericHeading(h) && !detect(h) && !isPublisher(h);
  // The offer's own title is the nearest good heading above its discount line (not, say, a
  // "Related promotions" box further down the page).
  const above = lines.slice(0, index).reverse();
  // A labelled field names the shop best: "Partner" / "Merchant: Ashadi Jewellers".
  const labelled = (() => {
    for (let i = 0; i < lines.length - 1; i++) {
      const inline = /^(?:partner|merchant|outlet|hotel|restaurant)\s*:\s*(.{3,60})$/i.exec(lines[i]!);
      if (inline) return inline[1]!;
      if (/^(?:##\s*)?(?:partner|merchant)\s*:?$/i.test(lines[i]!) && isNameLike(lines[i + 1]!)) return lines[i + 1]!;
    }
    return undefined;
  })();
  const name =
    (labelled && !isPublisher(cleanName(labelled)) ? labelled : undefined) ??
    above.filter((l) => l.startsWith("## ")).map(cleanName).find(goodHeading) ??
    above.find((l) => isNameLike(l) && !isPublisher(cleanName(l)));
  if (!name) return [];
  const title = shorten(composeTitle(cleanName(name), found), 80);
  if (!isGoodTitle(title)) return [];

  const window = lines.slice(Math.max(0, index - 4), index + 16).join(" ");
  const context = `${title} ${window}`;
  const { validFrom, validUntil, count: dateCount } = dateRange(window, today);
  const dates = { length: dateCount };

  // On a bank's own page its own cards are the offer; card names ("American Express") must not add another bank.
  const banks = merchant.type === "bank" ? [] : findMentions(context, merchants, "bank");
  const shops = merchant.type === "bank" ? findMentions(title, merchants, "shop") : [];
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
