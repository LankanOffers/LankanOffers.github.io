/**
 * Developer tool: re-run extraction on page text captured by the refresh preview
 * (REFRESH_DUMP_TEXT=1), to tune the rules without fetching the sites again.
 *
 *   npx tsx scripts/refresh/replay.ts <preview-log.txt>
 */
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { validateData } from "../../src/data/validate";
import { readSourceStatus } from "../../src/data/sources";
import { colomboDate } from "../../src/lib/dates";
import { acceptExtracted } from "./extract";
import { extractDetailWithRules, extractWithRules } from "./rules";

async function main() {
  const log = await readFile(process.argv[2]!, "utf8");
  const merchants = validateData(JSON.parse(await readFile(fileURLToPath(new URL("../../src/data/merchants.json", import.meta.url)), "utf8")), []).merchants;
  // Prefer the status printed by the same preview run (it maps offer pages to their listing pages).
  const printed = /<<<FILE src\/data\/source-status\.json\n([\s\S]*?)\n>>>FILE/.exec(log)?.[1];
  const status = readSourceStatus(
    JSON.parse(printed ?? (await readFile(fileURLToPath(new URL("../../src/data/source-status.json", import.meta.url)), "utf8"))),
  );
  const today = process.env.TODAY ?? colomboDate(new Date());
  const pages = new Map<string, string>();
  for (const m of log.matchAll(/<<<PAGE (\S+)\n([\s\S]*?)\n<<<LINKS\n/g)) if (!pages.has(m[1]!)) pages.set(m[1]!, m[2]!);
  let total = 0;
  for (const [url, text] of pages) {
    const s = status[url] ?? Object.entries(status).find(([, v]) => v.finalUrl === url)?.[1];
    if (!s) continue;
    const merchant = merchants.find((x) => x.id === s.merchantId)!;
    const via = s.via ? pages.get(s.via) : undefined;
    const input = { merchant, url, text, today };
    const raw = s.via ? extractDetailWithRules(input, merchants, new Set((via ?? "").split("\n").map((l) => l.trim()).filter(Boolean))) : extractWithRules(input, merchants);
    for (const r of raw) {
      const { offer, reason } = acceptExtracted(r, { merchant, merchants, pageUrl: url, pageText: text, today });
      if (offer) {
        total++;
        const value = offer.discountPercent !== undefined ? `${offer.discountPercent}%` : offer.emiMonths ? `EMI ${offer.emiMonths}` : offer.kind;
        console.log(`${merchant.id.padEnd(13)} [${value}] ${offer.title} | ${offer.bankIds.join(",")} | ${offer.merchantIds.join(",")} | ${offer.days?.join(",") ?? ""} | ${offer.validFrom ?? ""}..${offer.validUntil ?? ""}`);
      } else console.log(`${merchant.id.padEnd(13)} REJECTED ${r.title} (${reason})`);
    }
  }
  console.log(`\n${total} offers`);
}

main();
