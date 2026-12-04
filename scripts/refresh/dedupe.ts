import type { Offer } from "../../src/data/types";

/** "Laugfs Supermarkets (Pvt) Limited – 20% off" → "laugfs supermarkets". */
export function offerName(title: string): string {
  return title
    .split(" – ")[0]!
    .toLowerCase()
    .replace(/\((?:pvt|private)\)|\b(?:pvt|private|ltd|limited|plc|inc|co|company|group(?:\s+of\s+companies)?)\b\.?/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const detail = (o: Offer) => (o.validUntil ? 2 : 0) + (o.validFrom ? 1 : 0) + (o.minSpendLKR ? 1 : 0);
const value = (o: Offer) => [o.merchantId, o.kind, o.discountPercent ?? "", o.discountAmountLKR ?? "", o.emiMonths ?? ""].join("|");

/**
 * The same offer is often listed on several of a site's pages (a card on a listing and its own
 * page), sometimes naming the shop more briefly ("Mzion Hotel" vs "Mzion Hotel Weligama",
 * "(Pvt) Ltd"). Keeps one copy, preferring the one with more detail (dates), else the first.
 * Only auto-imported offers are merged; hand-written ones are always kept.
 */
export function dedupeOffers<T extends Offer>(offers: readonly T[]): T[] {
  const groups = new Map<string, T[]>();
  for (const o of offers) {
    if (!o.id.startsWith("auto-")) continue;
    const list = groups.get(value(o)) ?? [];
    list.push(o);
    groups.set(value(o), list);
  }
  const drop = new Set<T>();
  for (const list of groups.values()) {
    for (const o of list) {
      const a = offerName(o.title);
      if (a.length < 4) continue;
      const beaten = list.some((other) => {
        if (other === o || drop.has(other)) return false;
        const b = offerName(other.title);
        if (b.length < 4 || !(a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `))) return false;
        return detail(other) > detail(o) || (detail(other) === detail(o) && list.indexOf(other) < list.indexOf(o));
      });
      if (beaten) drop.add(o);
    }
  }
  // The kept copy takes a dropped copy's picture if it has none (listing cards often show one).
  const pictureFor = new Map<T, string>();
  for (const dropped of drop) {
    if (!dropped.imageUrl) continue;
    const group = groups.get(value(dropped))!;
    const name = offerName(dropped.title);
    const keeper = group.find((o) => !drop.has(o) && !o.imageUrl && (() => { const b = offerName(o.title); return name === b || name.startsWith(`${b} `) || b.startsWith(`${name} `); })());
    if (keeper && !pictureFor.has(keeper)) pictureFor.set(keeper, dropped.imageUrl);
  }
  return offers.filter((o) => !drop.has(o)).map((o) => (pictureFor.has(o) ? { ...o, imageUrl: pictureFor.get(o)! } : o));
}
