import { z } from "zod";
import type { Merchant, Offer } from "./types";

/**
 * Pure validation for the hand-editable JSON data. Used by src/data/load.ts (which
 * runs during `next build`) and by scripts/validate-data.ts.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.length > 0 && !url.username && !url.password;
  } catch {
    return false;
  }
}

const isoDate = z.string().refine(isValidIsoDate, { message: "must be a real date in YYYY-MM-DD format" });
const httpsUrl = z.string().refine(isHttpsUrl, { message: "must be an https:// URL" });
const kebabId = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, { message: "must be kebab-case (a-z, 0-9 and single hyphens)" });

const merchantSchema = z.strictObject({
  id: kebabId,
  name: z.string().trim().min(1).max(60),
  type: z.enum(["retail", "supermarket", "food", "travel", "bank"]),
  website: httpsUrl,
  categories: z.array(z.string().trim().min(1)).min(1),
});

const positiveInt = z.number().int().positive();

const offerSchema = z.strictObject({
  id: kebabId,
  merchantId: kebabId,
  title: z.string().trim().min(1).max(80),
  description: z.string().trim().min(1).max(280),
  kind: z.enum(["percent", "flat", "emi", "bogo", "cashback", "free_delivery", "bundle", "other"]),
  discountPercent: z.number().gt(0).lte(100).optional(),
  discountAmountLKR: positiveInt.optional(),
  emiMonths: positiveInt.max(60).optional(),
  minSpendLKR: positiveInt.optional(),
  maxDiscountLKR: positiveInt.optional(),
  bankIds: z.array(kebabId),
  merchantIds: z.array(kebabId),
  cardTypes: z.array(z.enum(["credit", "debit"])).min(1).optional(),
  days: z.array(z.enum(["mon", "tue", "wed", "thu", "fri", "sat", "sun"])).min(1).optional(),
  channel: z.array(z.enum(["online", "in_store", "app"])).min(1),
  category: z.string().trim().min(1),
  validFrom: isoDate.nullable(),
  validUntil: isoDate.nullable(),
  sourceUrl: httpsUrl,
  imageUrl: httpsUrl.optional(),
  lastVerified: isoDate,
  terms: z.string().trim().min(1).max(1000).optional(),
  isSample: z.boolean(),
  featured: z.boolean().optional(),
});

export class DataValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Lanka Offers data is invalid (${issues.length} problem${issues.length === 1 ? "" : "s"}):\n  - ${issues.join("\n  - ")}`);
    this.name = "DataValidationError";
  }
}

function formatZodIssues(prefix: string, error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.length ? `.${issue.path.join(".")}` : "";
    return `${prefix}${path}: ${issue.message}`;
  });
}

function findDuplicates(ids: string[]): string[] {
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) dupes.add(id);
    seen.add(id);
  }
  return [...dupes];
}

export interface Dataset {
  merchants: Merchant[];
  offers: Offer[];
}

/** Validates raw (unknown) JSON values and returns typed data, or throws DataValidationError. */
export function validateData(rawMerchants: unknown, rawOffers: unknown): Dataset {
  const issues: string[] = [];

  const merchantsResult = z.array(z.unknown()).safeParse(rawMerchants);
  const offersResult = z.array(z.unknown()).safeParse(rawOffers);
  if (!merchantsResult.success) issues.push("merchants.json: must be a JSON array");
  if (!offersResult.success) issues.push("offers.json: must be a JSON array");
  if (!merchantsResult.success || !offersResult.success) throw new DataValidationError(issues);

  const merchants: Merchant[] = [];
  merchantsResult.data.forEach((raw, index) => {
    const parsed = merchantSchema.safeParse(raw);
    const label = `merchants[${index}]${idLabel(raw)}`;
    if (parsed.success) merchants.push(parsed.data);
    else issues.push(...formatZodIssues(label, parsed.error));
  });

  const offers: Offer[] = [];
  offersResult.data.forEach((raw, index) => {
    const parsed = offerSchema.safeParse(raw);
    const label = `offers[${index}]${idLabel(raw)}`;
    if (parsed.success) offers.push(parsed.data);
    else issues.push(...formatZodIssues(label, parsed.error));
  });

  for (const id of findDuplicates(merchants.map((m) => m.id))) issues.push(`merchants: duplicate id "${id}"`);
  for (const id of findDuplicates(offers.map((o) => o.id))) issues.push(`offers: duplicate id "${id}"`);

  const byId = new Map(merchants.map((m) => [m.id, m]));
  for (const offer of offers) {
    const label = `offer "${offer.id}"`;
    if (!byId.has(offer.merchantId)) issues.push(`${label}: unknown merchantId "${offer.merchantId}"`);
    for (const bankId of offer.bankIds) {
      const bank = byId.get(bankId);
      if (!bank) issues.push(`${label}: unknown bankId "${bankId}"`);
      else if (bank.type !== "bank") issues.push(`${label}: bankIds entry "${bankId}" is a ${bank.type} merchant, not a bank`);
    }
    for (const merchantId of offer.merchantIds) {
      if (!byId.has(merchantId)) issues.push(`${label}: unknown merchantIds entry "${merchantId}"`);
    }
    if (offer.validFrom && offer.validUntil && offer.validUntil < offer.validFrom) {
      issues.push(`${label}: validUntil (${offer.validUntil}) is before validFrom (${offer.validFrom})`);
    }
    if (offer.kind === "emi" && offer.emiMonths === undefined) issues.push(`${label}: kind "emi" needs emiMonths`);
    if (offer.kind === "flat" && offer.discountAmountLKR === undefined) {
      issues.push(`${label}: kind "flat" needs discountAmountLKR`);
    }
    if (offer.kind === "percent" && offer.discountPercent === undefined) {
      issues.push(`${label}: kind "percent" needs discountPercent`);
    }
  }

  if (issues.length > 0) throw new DataValidationError(issues);
  return { merchants, offers };
}

function idLabel(raw: unknown): string {
  if (raw && typeof raw === "object" && "id" in raw && typeof raw.id === "string") return ` ("${raw.id}")`;
  return "";
}
