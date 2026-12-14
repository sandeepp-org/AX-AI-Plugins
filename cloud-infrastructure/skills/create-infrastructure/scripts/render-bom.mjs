#!/usr/bin/env node
// Render deploy/bom/<env>.bom.json to Markdown with computed subtotals, total, unverified count and a 2x-load column.
// Totals are computed here so that no number in the BOM is typed by hand.
import { resolve, dirname, basename } from "node:path";
import { existsSync, writeFileSync } from "node:fs";
import { parseArgs, readJson, usage, fail } from "./_lib.mjs";

const args = parseArgs(process.argv.slice(2));
if (args.flags.help || args._.length === 0) usage(`
Usage: node render-bom.mjs <path/to/<env>.bom.json> [--out <path/to/<env>.md>] [--load-multiplier 2]
Rules enforced:
  - a line with verified=true must name an evidence file that exists next to the BOM (bom/evidence/...)
  - a line with unitPrice 0 or missing is reported as unverified regardless of its flag
  - totals are computed; the Markdown carries the retrieval date of every line
`);
const bomPath = resolve(args._[0]);
const bom = readJson(bomPath);
const outPath = resolve(args.flags.out ?? bomPath.replace(/\.bom\.json$/, ".md"));
const mult = Number(args.flags["load-multiplier"] ?? 2);
const money = (n) => `${bom.currency} ${n.toFixed(2)}`;

const problems = [];
const rows = (bom.lines ?? []).map((l) => {
  const unitPrice = Number(l.unitPrice ?? 0);
  const qty = Number(l.quantity ?? 0);
  let verified = l.verified === true;
  if (verified) {
    const evidence = l.evidence ? resolve(dirname(bomPath), l.evidence) : null;
    if (!evidence || !existsSync(evidence)) { problems.push(`${l.id}: verified=true but evidence file missing (${l.evidence ?? "none"})`); verified = false; }
  }
  if (!(unitPrice > 0)) { if (l.verified === true) problems.push(`${l.id}: unitPrice is 0 or missing`); verified = false; }
  const monthly = unitPrice * qty;
  const atLoad = l.scalesWithLoad ? monthly * mult : monthly;
  return { ...l, unitPrice, qty, monthly, atLoad, verified };
});
if (problems.length > 0 && args.flags.strict) fail(problems.join("\n"));

const byCategory = new Map();
for (const r of rows) { if (!byCategory.has(r.category)) byCategory.set(r.category, []); byCategory.get(r.category).push(r); }
const total = rows.reduce((s, r) => s + r.monthly, 0);
const totalAtLoad = rows.reduce((s, r) => s + r.atLoad, 0);
const unverified = rows.filter((r) => !r.verified);

const lines = [];
lines.push(`# Bill of Materials — ${bom.environment} (${bom.provider}, ${bom.region})`, "");
lines.push(`Generated ${bom.generatedAt} · Currency ${bom.currency} · Lines ${rows.length} · **Unverified lines: ${unverified.length}** · Source file: ${basename(bomPath)}`, "");
lines.push(`| | Monthly at stated load | Monthly at ${mult}× load (lines that scale) |`, `|---|---|---|`, `| **Total** | **${money(total)}** | **${money(totalAtLoad)}** |`, "");
lines.push("## Assumptions", "", ...(bom.assumptions ?? []).map((a) => `- ${a}`), "");
for (const [category, catRows] of byCategory) {
  const sub = catRows.reduce((s, r) => s + r.monthly, 0);
  lines.push(`## ${category} — subtotal ${money(sub)}`, "");
  lines.push(`| Line | Description | SKU / meter | Quantity | Unit | Formula | Unit price | Monthly | Source | Retrieved | Verified |`, `|---|---|---|---|---|---|---|---|---|---|---|`);
  for (const r of catRows) lines.push(`| ${r.id} | ${r.description} | ${r.sku ?? ""} | ${r.qty} | ${r.unit ?? ""} | ${r.quantityFormula ?? ""} | ${r.unitPrice} | ${money(r.monthly)} | ${r.unitPriceSource ?? ""}${r.evidence ? ` ([evidence](${r.evidence}))` : ""} | ${r.retrievedAt ?? ""} | ${r.verified ? "Yes" : "**No**"} |`);
  lines.push("");
}
lines.push("## Top lines by cost", "", ...[...rows].sort((a, b) => b.monthly - a.monthly).slice(0, 5).map((r) => `- ${r.id}: ${money(r.monthly)} (${r.description})`), "");
lines.push("## Unverified lines", "", ...(unverified.length === 0 ? ["None."] : unverified.map((r) => `- ${r.id}: ${r.notes || "no official price retrieved"}`)), "");
if ((bom.optionalCommitments ?? []).length > 0) {
  lines.push("## Optional commitments (not in the baseline)", "", "| Commitment | Monthly saving | Evidence |", "|---|---|---|", ...bom.optionalCommitments.map((c) => `| ${c.description} | ${money(Number(c.monthlySaving ?? 0))} | ${c.evidence ?? ""} |`), "");
}
if (bom.calculatorLink) lines.push(`Shareable estimate: ${bom.calculatorLink}`, "");
lines.push("Estimate from the provider's list prices on the dates shown; actual bills vary with usage, taxes, currency and negotiated discounts. Expected accuracy ±20 % at the stated assumptions.", "");
if (problems.length > 0) lines.push("## Data problems found while rendering", "", ...problems.map((p) => `- ${p}`), "");
writeFileSync(outPath, lines.join("\n"));
process.stdout.write(`wrote ${outPath}: total ${money(total)}, at ${mult}x ${money(totalAtLoad)}, unverified ${unverified.length}/${rows.length}${problems.length ? `, problems ${problems.length}` : ""}\n`);
