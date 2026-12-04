/**
 * Offer pictures. Pages are read as text, so pictures are kept as marker lines in that text
 * ("the picture sits here"); an offer gets the picture closest to its own wording, on its card.
 * Only https pictures that look like content are used (no logos, icons, tracking pixels).
 */
import { htmlToText, normalizeForMatch } from "./html";

const MARK = "\u0007IMG\u0007";

const NOT_CONTENT = /(?:logo|icon|sprite|favicon|placeholder|loader|loading|spinner|avatar|flag|arrow|social|facebook|twitter|instagram|youtube|whatsapp|linkedin|tiktok|app-?store|google-?play|play-?store|blank|spacer|pixel|badge|qr-?code|about-?us)/i;

/** An https address of a picture worth showing, or null. */
export function usableImage(raw: string | undefined, baseUrl: string, width?: number, height?: number): string | null {
  if (!raw) return null;
  const value = raw.trim().replace(/^['"]|['"]$/g, "");
  if (!value || value.startsWith("data:") || /\{\{|\}\}/.test(value)) return null;
  let url: URL;
  try {
    url = new URL(value, baseUrl);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.href.length > 600) return null;
  if (/\.(?:svg|gif|ico)(?:$|\?)/i.test(url.pathname)) return null;
  if (NOT_CONTENT.test(decodeURIComponent(url.pathname).split("/").slice(-2).join("/"))) return null;
  if ((width !== undefined && width < 120) || (height !== undefined && height < 80)) return null;
  url.hash = "";
  return url.href;
}

const attr = (tag: string, name: string): string | undefined => {
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag);
  return m ? (m[1] ?? m[2] ?? m[3])?.replace(/&amp;/g, "&") : undefined;
};
const num = (v: string | undefined) => (v && /^\d+$/.test(v.trim()) ? Number(v) : undefined);

/** The largest candidate of a srcset ("a.jpg 480w, b.jpg 1024w" → "b.jpg"). */
function largestFromSrcset(srcset: string | undefined): string | undefined {
  if (!srcset) return undefined;
  const candidates = srcset
    .split(/,\s+/)
    .map((part) => part.trim().split(/\s+/))
    .filter((p) => p[0])
    .map(([src, size]) => ({ src: src!, size: Number.parseFloat(size ?? "1") || 1 }));
  return candidates.sort((a, b) => b.size - a.size)[0]?.src;
}

function imageOfTag(tag: string, baseUrl: string): string | null {
  const width = num(attr(tag, "width"));
  const height = num(attr(tag, "height"));
  for (const raw of [attr(tag, "data-src"), attr(tag, "data-lazy-src"), attr(tag, "data-original"), largestFromSrcset(attr(tag, "data-srcset")), largestFromSrcset(attr(tag, "srcset")), attr(tag, "src")]) {
    const url = usableImage(raw, baseUrl, width, height);
    if (url) return url;
  }
  return null;
}

export interface PageEntry {
  text?: string;
  image?: string;
}

/** The page as text lines with picture markers where pictures stand, plus its share picture. */
export function pageWithImages(html: string, baseUrl: string): { entries: PageEntry[]; shareImage: string | null } {
  const marked = html
    .replace(/<img\b[^>]*>/gi, (tag) => {
      const url = imageOfTag(tag, baseUrl);
      return url ? `<div>${MARK}${encodeURIComponent(url)}</div>` : " ";
    })
    // Cards often show their picture as a CSS background.
    .replace(/<(?!img\b)[a-z][a-z0-9-]*\b[^>]*\bstyle\s*=\s*("[^"]*"|'[^']*')[^>]*>/gi, (tag, style: string) => {
      const m = /background(?:-image)?\s*:[^;]*url\(\s*(?:&quot;|["'])?([^"')&]+)/i.exec(style);
      const url = m ? usableImage(m[1], baseUrl) : null;
      return url ? `${tag}<div>${MARK}${encodeURIComponent(url)}</div>` : tag;
    });
  const entries = htmlToText(marked)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line): PageEntry[] => {
      if (!line.includes(MARK)) return [{ text: line }];
      // A marker can share a line with inline text; split them apart.
      return line.split(MARK).flatMap((part, i): PageEntry[] => {
        if (i === 0) return part.trim() ? [{ text: part.trim() }] : [];
        const [encoded, ...rest] = part.split(/\s+/);
        const tail = rest.join(" ").trim();
        let image: string | undefined;
        try {
          image = decodeURIComponent(encoded!);
        } catch {
          image = undefined;
        }
        return [...(image ? [{ image }] : []), ...(tail ? [{ text: tail }] : [])];
      });
    });
  const og = /<meta\b[^>]*(?:property|name)\s*=\s*["'](?:og:image(?::secure_url)?|twitter:image)["'][^>]*>/i.exec(html);
  const shareImage = og ? usableImage(attr(og[0], "content"), baseUrl) : null;
  return { entries, shareImage };
}

/**
 * Picks a picture for each offer by its evidence (the page wording it was read from): the closest
 * picture before it on the same card, else just after it, never one that belongs to another offer.
 * Pictures repeated on a listing (icons) are ignored. On a page about one offer, `frame` holds the
 * lines of the listing it was linked from: pictures in the shared header and footer are ignored, and
 * the page's share picture or its first content picture is the fallback.
 */
export function imagesForOffers(
  evidences: readonly string[],
  page: { entries: readonly PageEntry[]; shareImage: string | null },
  frame?: readonly string[],
  names?: readonly string[],
): (string | null)[] {
  const { entries, shareImage } = page;
  const single = frame !== undefined;
  const counts = new Map<string, number>();
  for (const e of entries) if (e.image) counts.set(e.image, (counts.get(e.image) ?? 0) + 1);

  // Content range: between the first and last line that isn't also on the listing (site chrome).
  let start = 0;
  let end = entries.length - 1;
  if (single) {
    const chrome = new Set(frame.map(normalizeForMatch));
    const own = entries.map((e, i) => (e.text && !chrome.has(normalizeForMatch(e.text)) ? i : -1)).filter((i) => i >= 0);
    if (own.length > 0) {
      // A picture just above the first own line (the offer's banner) still belongs to the content.
      start = Math.max(0, own[0]! - 3);
      end = own[own.length - 1]!;
    }
  }
  const ok = (i: number): boolean => {
    const url = entries[i]?.image;
    return !!url && i >= start && i <= end && (single || (counts.get(url) ?? 0) <= 2);
  };

  const norm = entries.map((e) => (e.text ? normalizeForMatch(e.text) : ""));
  const lineOf = (evidence: string): number => {
    const target = normalizeForMatch(evidence);
    if (target.length < 4) return -1;
    let index = norm.findIndex((t) => t.includes(target));
    if (index < 0) {
      const head = target.slice(0, 40);
      index = norm.findIndex((t) => t.length >= 8 && (t.includes(head) || head.includes(t)));
    }
    return index;
  };
  const anchors = evidences.map(lineOf);
  const taken = new Set(anchors.filter((i) => i >= 0));

  const found = anchors.map((at): { image: string; at: number; index: number } | null => {
    const image = nearby(at);
    return image ? { image, at: entries.findIndex((e) => e.image === image), index: at } : null;
  });
  if (single || !names) return found.map((f) => f?.image ?? fallback());
  return checkNames(
    found.map((f) => f && { image: f.image, distance: Math.abs(f.at - f.index) }),
    names,
  );

  function nearby(at: number): string | null {
    if (at >= 0) {
      for (let i = at - 1, steps = 0; i >= 0 && steps < 8; i--) {
        if (taken.has(i)) break; // the card above belongs to another offer
        if (entries[i]!.image) {
          if (ok(i)) return entries[i]!.image!;
          continue;
        }
        steps++;
      }
      for (let i = at + 1, steps = 0; i < entries.length && steps < 3; i++) {
        if (taken.has(i)) break;
        if (entries[i]!.image) {
          // A picture shortly before another offer's wording is the top of that offer's card.
          if ([...taken].some((t) => t > i && t <= i + 4)) break;
          if (ok(i)) return entries[i]!.image!;
          continue;
        }
        steps++;
      }
    }
    return null;
  }

  function fallback(): string | null {
    if (!single) return null;
    if (shareImage) return shareImage;
    const first = entries.findIndex((_, i) => ok(i));
    return first >= 0 ? entries[first]!.image! : null;
  }
}

const GENERIC = new Set(
  "new project image images img banner banners offer offers promo promotion promotions card cards web final copy post artwork creative cover thumb thumbnail main desktop mobile large small blob media upload uploads photo pic untitled screenshot slider slide hero home page merchant merchants group jpeg jpg png webp edit edited version design artboard frame layer resized scaled".split(" "),
);
/** Words of a picture's file name ("ekoh/safari-tissa.jpg" → safari, tissa), without generic words. */
function fileWords(url: string): string[] {
  let file = url.split(/[?#]/)[0]!.split("/").pop() ?? "";
  try {
    file = decodeURIComponent(file);
  } catch {
    /* keep as is */
  }
  file = file.replace(/\.[a-z0-9]+$/i, "");
  if (/[0-9a-f]{8,}/i.test(file.replace(/[-_]/g, "")) && /\d/.test(file)) return []; // a hash, not a name
  return file
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 3 && !GENERIC.has(w));
}
const nameWords = (title: string) =>
  title
    .split(" – ")[0]!
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3 && !["the", "and", "hotel", "hotels", "resort", "restaurant", "pvt", "ltd", "plc"].includes(w));
/** How many of the name's words the file name carries ("thegoldavenue" counts "gold" and "avenue"). */
function overlap(file: readonly string[], name: readonly string[]): number {
  const joined = file.join("");
  return name.filter(
    (w) =>
      file.includes(w) ||
      (w.length >= 4 && joined.includes(w)) ||
      file.some((f) => (f.length >= 4 && w.startsWith(f)) || (f.length >= 5 && w.length >= 5 && oneEditApart(f, w))),
  ).length;
}
/** "orichid" and "orchid", "akmaara" and "amaara": a typo in the file name. */
function oneEditApart(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const tail = (x: string, n: number) => x.slice(i + n);
  return tail(a, 1) === tail(b, 1) || tail(a, 1) === tail(b, 0) || tail(a, 0) === tail(b, 1);
}

/**
 * On a listing, a picture whose file is named after something only goes to offers of that name
 * (a picture named "thilakma.jpg" is never Dress Line's; "orichid.jpg" is Orchid Plaza's). A picture that would go to several offers
 * of different merchants stays only with the best-named one, else the closest one.
 */
function checkNames(found: readonly ({ image: string; distance: number } | null)[], names: readonly string[]): (string | null)[] {
  const words = names.map(nameWords);
  const result = found.map((f, i) => {
    if (!f) return null;
    // A file named after someone (a word of 4+ letters) must be named after this offer's merchant.
    const file = fileWords(f.image);
    return !file.some((w) => w.length >= 4) || overlap(file, words[i]!) > 0 ? f.image : null;
  });
  const byImage = new Map<string, number[]>();
  result.forEach((image, i) => image && byImage.set(image, [...(byImage.get(image) ?? []), i]));
  for (const [image, holders] of byImage) {
    const merchants = new Set(holders.map((i) => words[i]!.join(" ")));
    if (merchants.size < 2) continue;
    const file = fileWords(image);
    const score = (i: number) => overlap(file, words[i]!) * 1000 - (found[i]?.distance ?? 0);
    const best = holders.reduce((a, b) => (score(b) > score(a) ? b : a));
    for (const i of holders) if (words[i]!.join(" ") !== words[best]!.join(" ")) result[i] = null;
  }
  return result;
}
