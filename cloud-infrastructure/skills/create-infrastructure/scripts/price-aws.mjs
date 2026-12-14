#!/usr/bin/env node
// Query the AWS Price List Query API through the AWS CLI (aws pricing get-products) and save the matching products with
// their on-demand price dimensions and the retrieval time. Needs an authenticated AWS CLI; the Pricing API is served from
// us-east-1, eu-central-1 and ap-south-1 regardless of the priced region (filter on regionCode).
import { execFileSync } from "node:child_process";
import { parseArgs, asList, writeOut, nowIso, usage, fail } from "./_lib.mjs";

const args = parseArgs(process.argv.slice(2));
if (args.flags.help || (!args.flags.service && !args.flags["list-services"])) usage(`
Usage:
  node price-aws.mjs --service <ServiceCode> --filter <Field>=<Value> [--filter ...] [--out <file>] [--profile <p>] [--endpoint-region us-east-1] [--max 100] [--term OnDemand|Reserved]
  node price-aws.mjs --service <ServiceCode> --list-attributes                    # attribute names usable in --filter
  node price-aws.mjs --service <ServiceCode> --describe <AttributeName>          # distinct values of one attribute
  node price-aws.mjs --list-services
Examples:
  --service AmazonRDS --filter regionCode=ap-southeast-1 --filter instanceType=db.t4g.medium --filter databaseEngine=PostgreSQL --filter deploymentOption=Multi-AZ
  --service AmazonEC2 --filter regionCode=ap-southeast-1 --filter instanceType=t3.medium --filter operatingSystem=Linux --filter tenancy=Shared --filter preInstalledSw=NA --filter capacitystatus=Used
  --service AmazonECS --filter regionCode=ap-southeast-1 --filter cputype=perCPU
Output: { source, retrievedAt, query, count, items: [{ sku, productFamily, attributes, prices: [{ unit, pricePerUnit, currency, description, termAttributes }] }] }
`);

const endpointRegion = args.flags["endpoint-region"] ?? "us-east-1";
const base = ["pricing", "--region", endpointRegion, "--output", "json"];
if (args.flags.profile) base.push("--profile", args.flags.profile);
const run = (cmdArgs) => {
  try { return JSON.parse(execFileSync("aws", [...base, ...cmdArgs], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })); }
  catch (e) { fail(`aws cli failed: ${e.stderr?.toString().trim() || e.message}`); return undefined; }
};

if (args.flags["list-services"]) {
  const r = run(["describe-services"]);
  writeOut(args.flags.out, { source: "AWS Price List Query API (describe-services)", retrievedAt: nowIso(), items: r.Services.map((s) => s.ServiceCode) });
  process.exit(0);
}
const service = args.flags.service;
if (args.flags["list-attributes"]) {
  const r = run(["describe-services", "--service-code", service]);
  writeOut(args.flags.out, { source: "AWS Price List Query API (describe-services)", retrievedAt: nowIso(), service, attributes: r.Services[0]?.AttributeNames ?? [] });
  process.exit(0);
}
if (args.flags.describe) {
  const r = run(["get-attribute-values", "--service-code", service, "--attribute-name", args.flags.describe, "--max-results", "100"]);
  writeOut(args.flags.out, { source: "AWS Price List Query API (get-attribute-values)", retrievedAt: nowIso(), service, attribute: args.flags.describe, values: r.AttributeValues.map((v) => v.Value) });
  process.exit(0);
}
const filters = asList(args.flags.filter).map((f) => {
  const idx = f.indexOf("=");
  if (idx < 0) fail(`filter must be Field=Value: ${f}`);
  return { Type: "TERM_MATCH", Field: f.slice(0, idx), Value: f.slice(idx + 1) };
});
const term = args.flags.term ?? "OnDemand";
const cmdArgs = ["get-products", "--service-code", service, "--max-results", String(args.flags.max ?? 100)];
if (filters.length) cmdArgs.push("--filters", JSON.stringify(filters));
const r = run(cmdArgs);
const items = (r.PriceList ?? []).map((raw) => {
  const p = typeof raw === "string" ? JSON.parse(raw) : raw;
  const prices = [];
  for (const offer of Object.values(p.terms?.[term] ?? {})) {
    for (const dim of Object.values(offer.priceDimensions ?? {})) {
      const [currency, value] = Object.entries(dim.pricePerUnit ?? {})[0] ?? ["", ""];
      prices.push({ unit: dim.unit, pricePerUnit: Number(value), currency, description: dim.description, beginRange: dim.beginRange, endRange: dim.endRange, termAttributes: offer.termAttributes ?? {} });
    }
  }
  return { sku: p.product?.sku, productFamily: p.product?.productFamily, attributes: p.product?.attributes ?? {}, prices };
});
writeOut(args.flags.out, { source: "AWS Price List Query API (get-products)", endpointRegion, retrievedAt: nowIso(), query: { service, term, filters }, count: items.length, truncated: Boolean(r.NextToken), items });
