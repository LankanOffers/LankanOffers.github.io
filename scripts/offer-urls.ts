/**
 * Manage src/data/offer-urls.json from the command line.
 *
 *   npm run url:add -- <url> [--merchant <id>] [--label "Card offers"] [--notes "..."] [--disabled] [--render]
 *       Adds a page to the list (validated: https, known merchant, no duplicates).
 *
 *   npm run url:check -- <url> [--merchant <id>] [--render]
 *       Fetches the page now and shows which offers would be shown on the site and
 *       which would be rejected, without changing anything. Uses the built-in rules,
 *       or AI when GITHUB_TOKEN (GitHub Models) or ANTHROPIC_API_KEY is set. --render opens
 *       the page in a headless browser, for pages that only show offers after JavaScript runs.
 *
 *   npm run url:list
 *       Lists the configured URLs with their last check result.
 */
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Merchant } from "../src/data/types";
import { inferMerchantId, isOfficialSite, normalizeUrl, readSourceStatus, validateOfferUrls } from "../src/data/sources";
import { DataValidationError, isHttpsUrl, validateData } from "../src/data/validate";
import { colomboDate } from "../src/lib/dates";
import { formatColomboDateTime } from "../src/lib/format";
import { chooseAiExtractor } from "./refresh/adapters/official-pages";
import { acceptExtracted } from "./refresh/extract";
import { htmlToText } from "./refresh/html";
import { politeFetch } from "./refresh/http";
import { createRenderer } from "./refresh/render";
import { extractWithRules } from "./refresh/rules";

const FILE = fileURLToPath(new URL("../src/data/offer-urls.json", import.meta.url));
const MERCHANTS = fileURLToPath(new URL("../src/data/merchants.json", import.meta.url));
const STATUS = fileURLToPath(new URL("../src/data/source-status.json", import.meta.url));

export interface AddOptions {
  url: string;
  merchantId?: string;
  label?: string;
  notes?: string;
  enabled?: boolean;
  render?: boolean;
}

/** Pure: returns the updated file object, or throws DataValidationError with a clear message. */
export function addOfferUrl(file: { $comment?: string; urls: unknown[] }, options: AddOptions, merchants: readonly Merchant[]) {
  if (!isHttpsUrl(options.url)) throw new DataValidationError([`${options.url} is not an https:// URL`]);
  const url = normalizeUrl(options.url);
  const merchantId = options.merchantId ?? inferMerchantId(url, merchants);
  if (!merchantId) {
    throw new DataValidationError([
      `Can't tell which merchant ${url} belongs to. Add --merchant <id>. Known ids: ${merchants.map((m) => m.id).join(", ")}`,
    ]);
  }
  const entry = {
    url,
    // Store the merchant explicitly only when it can't be worked out from the URL.
    ...(inferMerchantId(url, merchants) !== merchantId && { merchantId }),
    ...(options.label && { label: options.label }),
    ...(options.enabled === false && { enabled: false }),
    ...(options.render && { render: true }),
    ...(options.notes && { notes: options.notes }),
  };
  const next = { ...file, urls: [...file.urls, entry] };
  validateOfferUrls(next, merchants); // duplicates, unknown merchant, bad fields
  return next;
}

function parseArgs(argv: string[]) {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const value = argv[i + 1];
      if (value !== undefined && !value.startsWith("--") && key !== "disabled" && key !== "render") {
        flags[key] = value;
        i++;
      } else flags[key] = true;
    } else positional.push(arg);
  }
  return { positional, flags };
}

async function loadMerchants(): Promise<Merchant[]> {
  return validateData(JSON.parse(await readFile(MERCHANTS, "utf8")), []).merchants;
}

async function add(argv: string[]) {
  const { positional, flags } = parseArgs(argv);
  const url = positional[0];
  if (!url) throw new DataValidationError(["Usage: npm run url:add -- <url> [--merchant <id>] [--label \"...\"] [--notes \"...\"] [--disabled]"]);
  const merchants = await loadMerchants();
  const file = JSON.parse(await readFile(FILE, "utf8"));
  const next = addOfferUrl(
    file,
    {
      url,
      merchantId: typeof flags.merchant === "string" ? flags.merchant : undefined,
      label: typeof flags.label === "string" ? flags.label : undefined,
      notes: typeof flags.notes === "string" ? flags.notes : undefined,
      enabled: flags.disabled ? false : true,
      render: Boolean(flags.render),
    },
    merchants,
  );
  await writeFile(FILE, `${JSON.stringify(next, null, 2)}\n`);
  const added = validateOfferUrls(next, merchants).at(-1)!;
  const merchant = merchants.find((m) => m.id === added.merchantId)!;
  console.log(`✔ Added ${added.url} for ${merchant.name}.`);
  if (!isOfficialSite(added.url, merchant)) console.log(`  Note: this page is not on ${merchant.name}'s own website (${merchant.website}).`);
  console.log(`  Preview it:  npm run url:check -- ${added.url}`);
  console.log("  Commit src/data/offer-urls.json; the site reads the page on its next update (straight away when pushed to main).");
}

async function check(argv: string[]) {
  const { positional, flags } = parseArgs(argv);
  const raw = positional[0];
  if (!raw || !isHttpsUrl(raw)) throw new DataValidationError(["Usage: npm run url:check -- <https url> [--merchant <id>]"]);
  const url = normalizeUrl(raw);
  const merchants = await loadMerchants();
  const merchantId = (typeof flags.merchant === "string" && flags.merchant) || inferMerchantId(url, merchants);
  const merchant = merchants.find((m) => m.id === merchantId);
  if (!merchant) throw new DataValidationError([`Can't tell which merchant ${url} belongs to. Add --merchant <id>.`]);
  const today = colomboDate(new Date());

  console.log(`Checking ${url} for ${merchant.name}${flags.render ? " (headless browser)" : ""}…`);
  let page;
  if (flags.render) {
    const renderer = await createRenderer((l) => console.log(l));
    if (!renderer) throw new DataValidationError(["--render needs Playwright's Chromium: npx playwright install chromium"]);
    try {
      page = await renderer.render(url);
    } finally {
      await renderer.close();
    }
  } else page = await politeFetch(url);
  const text = htmlToText(page.body);
  console.log(`Fetched ${page.url} (${page.contentType || "unknown type"}, ${text.length.toLocaleString("en-US")} characters of text).`);
  if (text.length < 200) {
    console.log("✖ The page has almost no text without JavaScript, so offers can't be read from it. Try another page that lists the offers.");
    return;
  }
  const ai = chooseAiExtractor(process.env, (l) => console.log(l));
  let extracted;
  let used = "built-in rules";
  if (ai) {
    try {
      extracted = await ai.extract({ merchant, url: page.url, text, today });
      used = ai.name;
    } catch (error) {
      console.log(`  ${ai.name} failed (${(error as Error).message}); using built-in rules.`);
    }
  }
  extracted ??= extractWithRules({ merchant, url: page.url, text, today }, merchants);
  console.log(`Read with ${used}: ${extracted.length} candidate offer(s).\n`);
  let kept = 0;
  for (const candidate of extracted) {
    const { offer, reason } = acceptExtracted(candidate, { merchant, merchants, pageUrl: page.url, pageText: text, today });
    if (offer) {
      kept++;
      const value = offer.discountPercent ? `${offer.discountPercent}%` : offer.discountAmountLKR ? `LKR ${offer.discountAmountLKR}` : offer.emiMonths ? `${offer.emiMonths} mo EMI` : offer.kind;
      console.log(`  ✔ ${offer.title}\n      ${value} · ${offer.validUntil ? `until ${offer.validUntil}` : "no end date"}${offer.bankIds.length ? ` · ${offer.bankIds.join(", ")}` : ""}`);
    } else {
      console.log(`  ✖ ${candidate.title.slice(0, 70)}  (rejected: ${reason})`);
    }
  }
  console.log(`\n${kept} offer(s) would be shown on the site. Nothing was saved.`);
}

async function list() {
  const merchants = await loadMerchants();
  const urls = validateOfferUrls(JSON.parse(await readFile(FILE, "utf8")), merchants);
  const status = readSourceStatus(JSON.parse(await readFile(STATUS, "utf8").catch(() => "{}")));
  if (urls.length === 0) {
    console.log("No offer URLs yet. Add one with: npm run url:add -- <url>");
    return;
  }
  for (const entry of urls) {
    const s = status[entry.url];
    const name = merchants.find((m) => m.id === entry.merchantId)?.name ?? entry.merchantId;
    const state = !entry.enabled ? "paused" : s ? `${s.result}, ${s.offers} offer(s), checked ${s.checkedOn}` : "not checked yet";
    console.log(`${entry.url}\n  ${name}${entry.label ? ` · ${entry.label}` : ""} · ${state}${s?.message ? `\n  ${s.message}` : ""}`);
  }
  console.log(`\n${urls.length} URL(s). Listed ${formatColomboDateTime(new Date().toISOString())}.`);
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const [command, ...rest] = process.argv.slice(2);
  const run = command === "add" ? add : command === "check" ? check : command === "list" ? list : null;
  if (!run) {
    console.error("Usage: tsx scripts/offer-urls.ts add|check|list …");
    process.exit(1);
  }
  run(rest).catch((error: unknown) => {
    console.error(error instanceof DataValidationError ? `✖ ${error.issues.join("\n✖ ")}` : `✖ ${(error as Error).message}`);
    process.exit(1);
  });
}
