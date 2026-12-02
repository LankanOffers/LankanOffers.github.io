/**
 * npm run refresh:report
 *
 * Prints the auto-imported offers and page statuses in src/data (after `npm run refresh`),
 * so a run can be reviewed before it is published. Used by the refresh-preview workflow.
 */
import { appendFile, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { Offer } from "../../src/data/types";
import { readSourceStatus } from "../../src/data/sources";

const read = async (path: string) => JSON.parse(await readFile(fileURLToPath(new URL(path, import.meta.url)), "utf8"));

function value(o: Offer): string {
  if (o.discountPercent !== undefined) return `${o.discountPercent}%${o.kind === "cashback" ? " cashback" : ""}`;
  if (o.discountAmountLKR !== undefined) return `LKR ${o.discountAmountLKR.toLocaleString("en-US")}`;
  if (o.emiMonths !== undefined) return `0% EMI ${o.emiMonths} mo`;
  return o.kind;
}

async function main() {
  const offers = (await read("../../src/data/offers.json")) as Offer[];
  const status = readSourceStatus(await read("../../src/data/source-status.json"));
  const auto = offers.filter((o) => o.id.startsWith("auto-"));
  const lines: string[] = [];
  lines.push(`Offers: ${offers.length} total, ${auto.length} auto-imported, ${offers.filter((o) => o.isSample).length} sample.`);
  const byMerchant = new Map<string, Offer[]>();
  for (const o of auto) byMerchant.set(o.merchantId, [...(byMerchant.get(o.merchantId) ?? []), o]);
  for (const [merchant, list] of [...byMerchant.entries()].sort()) {
    lines.push(`\n## ${merchant} (${list.length})`);
    for (const o of list) {
      const extra = [o.bankIds.join(","), o.merchantIds.join(","), o.days?.join(","), o.validFrom && `from ${o.validFrom}`, o.validUntil ? `until ${o.validUntil}` : "no end date"].filter(Boolean).join(" | ");
      lines.push(`- [${value(o)}] ${o.title}  —  ${extra}\n    ${o.sourceUrl}`);
    }
  }
  const counts: Record<string, number> = {};
  for (const s of Object.values(status)) counts[s.result] = (counts[s.result] ?? 0) + 1;
  lines.push(`\n## Pages: ${Object.keys(status).length} ${JSON.stringify(counts)}`);
  for (const [url, s] of Object.entries(status)) lines.push(`- ${s.result.padEnd(9)} ${String(s.offers).padStart(3)}  ${s.extractor ?? "-"}  ${url}${s.message ? `  (${s.message.slice(0, 120)})` : ""}`);
  const text = lines.join("\n");
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `### Refresh preview\n\n\`\`\`\n${text}\n\`\`\`\n`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
