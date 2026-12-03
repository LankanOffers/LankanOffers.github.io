/**
 * Small, dependency-free HTML helpers for the refresh pipeline. They only need to
 * turn a promotions page into readable text and a list of links. They never
 * execute anything from the page.
 */

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  hellip: "…",
  laquo: "«",
  raquo: "»",
  lsaquo: "‹",
  rsaquo: "›",
  bull: "•",
  middot: "·",
  copy: "©",
  reg: "®",
  trade: "™",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === "#") {
      const code = entity[1]?.toLowerCase() === "x" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : match;
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
  });
}

const DROP_ELEMENTS = /<(script|style|noscript|svg|template|iframe|head)\b[\s\S]*?<\/\1\s*>/gi;
const BLOCK_TAGS = /<\/?(?:p|div|section|article|header|footer|li|ul|ol|tr|td|th|table|h[1-6]|br|hr|main|aside|nav|figure|figcaption|dd|dt|dl|blockquote)\b[^>]*>/gi;

/** Visible text of a page, one block per line, whitespace collapsed. */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(DROP_ELEMENTS, " ")
      // Keep headings recognisable ("## Name"): they usually name the shop, hotel or offer.
      .replace(/<h[1-6]\b[^>]*>/gi, "\n## ")
      .replace(BLOCK_TAGS, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/[ \t\f\v ]+/g, " ")
    .replace(/ *\n[\s\n]*/g, "\n")
    // Unfilled client-side templates ({{promo.slug}}) and attribute leftovers ('slug}}">').
    .replace(/\{\{[^}]*\}\}/g, "")
    .replace(/[^\s]*\}\}["']?>?/g, "")
    .replace(/^##\s*$/gm, "")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

export interface PageLink {
  url: string;
  text: string;
}

/** Absolute http(s) links on a page with their visible text. */
export function extractLinks(html: string, baseUrl: string): PageLink[] {
  const links: PageLink[] = [];
  const anchor = /<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi;
  for (const match of html.matchAll(anchor)) {
    const href = decodeEntities((match[1] ?? match[2] ?? match[3] ?? "").trim());
    if (!href || href.startsWith("#") || /^(?:javascript|mailto|tel):/i.test(href) || /\{\{|\}\}/.test(href)) continue;
    try {
      let url = new URL(href, baseUrl);
      // Some sites write absolute URLs as relative ones ("/https://site/x"); use the embedded URL.
      const embedded = /^\/+(https?:\/\/.+)$/i.exec(url.pathname + url.search);
      if (embedded) url = new URL(embedded[1]!.replace(/^(https?:)\/+/i, "$1//"));
      if (url.protocol !== "https:" && url.protocol !== "http:") continue;
      url.hash = "";
      links.push({ url: url.href, text: htmlToText(match[4] ?? "").replace(/\s+/g, " ").slice(0, 120) });
    } catch {
      // Ignore malformed hrefs.
    }
  }
  return links;
}

/** Whitespace- and case-insensitive form used to check that quoted evidence is really on the page. */
export function normalizeForMatch(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[‘’`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}
