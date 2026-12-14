#!/usr/bin/env node
// Query the Google Cloud Billing Catalog API (services and SKUs) and save matching SKUs with decimal unit prices and the
// retrieval time. Authenticates with GOOGLE_API_KEY if set, else with `gcloud auth print-access-token`.
import { execFileSync } from "node:child_process";
import { parseArgs, asList, writeOut, nowIso, usage, fail } from "./_lib.mjs";

const args = parseArgs(process.argv.slice(2));
if (args.flags.help || (!args.flags.service && !args.flags["list-services"])) usage(`
Usage:
  node price-gcp.mjs --list-services [--out <file>]
  node price-gcp.mjs --service "<display name or services/ID>" [--region asia-southeast1] [--sku-filter <text>]... [--currency USD] [--out <file>] [--max-pages 10]
Examples:
  --service "Cloud Run" --region asia-southeast1 --sku-filter "CPU Allocation Time"
  --service "Cloud SQL" --region asia-southeast1 --sku-filter "Regional - vCPU" --sku-filter PostgreSQL
  --service "Compute Engine" --region asia-southeast1 --sku-filter "Cloud NAT"
Every --sku-filter must appear (case-insensitive) in the SKU description. --region keeps SKUs whose serviceRegions include the region or "global".
Output: { source, retrievedAt, query, count, items: [{ skuId, description, category, serviceRegions, usageUnit, rates: [{ startUsageAmount, price, currency }] }] }
`);
const auth = () => {
  if (process.env.GOOGLE_API_KEY) return { param: `key=${encodeURIComponent(process.env.GOOGLE_API_KEY)}`, headers: {} };
  try { const token = execFileSync("gcloud", ["auth", "print-access-token"], { encoding: "utf8" }).trim(); return { param: "", headers: { Authorization: `Bearer ${token}` } }; }
  catch (e) { fail(`no GOOGLE_API_KEY and gcloud token unavailable: ${e.stderr?.toString().trim() || e.message}`); return undefined; }
};
const a = auth();
const get = async (path, params) => {
  const qs = [a.param, ...params].filter(Boolean).join("&");
  const res = await fetch(`https://cloudbilling.googleapis.com/v1/${path}${qs ? `?${qs}` : ""}`, { headers: a.headers });
  if (!res.ok) fail(`Cloud Billing Catalog API returned ${res.status}: ${await res.text()}`);
  return res.json();
};
const listServices = async () => {
  const out = []; let token;
  do { const body = await get("services", ["pageSize=5000", token ? `pageToken=${token}` : ""]); out.push(...(body.services ?? [])); token = body.nextPageToken; } while (token);
  return out;
};
if (args.flags["list-services"]) {
  const services = await listServices();
  writeOut(args.flags.out, { source: "Google Cloud Billing Catalog API (services.list)", retrievedAt: nowIso(), count: services.length, items: services.map((s) => ({ name: s.name, serviceId: s.serviceId, displayName: s.displayName })) });
  process.exit(0);
}
let serviceName = args.flags.service;
if (!serviceName.startsWith("services/")) {
  const match = (await listServices()).find((s) => s.displayName.toLowerCase() === serviceName.toLowerCase());
  if (!match) fail(`service "${serviceName}" not found; run --list-services`);
  serviceName = match.name;
}
const currency = args.flags.currency ?? "USD";
const filters = asList(args.flags["sku-filter"]).map((f) => f.toLowerCase());
const region = args.flags.region;
const maxPages = Number(args.flags["max-pages"] ?? 10);
const items = []; let token; let pages = 0;
do {
  const body = await get(`${serviceName}/skus`, ["pageSize=5000", `currencyCode=${currency}`, token ? `pageToken=${token}` : ""]);
  for (const sku of body.skus ?? []) {
    const desc = (sku.description ?? "").toLowerCase();
    if (!filters.every((f) => desc.includes(f))) continue;
    if (region && !(sku.serviceRegions ?? []).some((r) => r === region || r === "global")) continue;
    const info = sku.pricingInfo?.[0];
    const expr = info?.pricingExpression ?? {};
    items.push({ skuId: sku.skuId, description: sku.description, category: sku.category, serviceRegions: sku.serviceRegions, usageUnit: expr.usageUnit, usageUnitDescription: expr.usageUnitDescription, baseUnitConversionFactor: expr.baseUnitConversionFactor, effectiveTime: info?.effectiveTime,
      rates: (expr.tieredRates ?? []).map((t) => ({ startUsageAmount: t.startUsageAmount, price: Number(t.unitPrice?.units ?? 0) + Number(t.unitPrice?.nanos ?? 0) / 1e9, currency: t.unitPrice?.currencyCode })) });
  }
  token = body.nextPageToken; pages += 1;
} while (token && pages < maxPages);
writeOut(args.flags.out, { source: "Google Cloud Billing Catalog API (skus.list)", retrievedAt: nowIso(), query: { service: serviceName, region, skuFilters: filters, currency }, count: items.length, truncated: Boolean(token), items });
