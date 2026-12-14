#!/usr/bin/env node
// Query the Azure Retail Prices API (public, no authentication) and save the matching meters with the retrieval time.
// Follows NextPageLink until done or --max-pages is reached.
import { parseArgs, writeOut, nowIso, usage, fail } from "./_lib.mjs";

const args = parseArgs(process.argv.slice(2));
if (args.flags.help || !args.flags.filter) usage(`
Usage:
  node price-azure.mjs --filter "<OData filter>" [--currency USD] [--out <file>] [--max-pages 5] [--api-version 2023-01-01-preview]
Filter fields: serviceName, serviceFamily, productName, skuName, armSkuName, armRegionName (e.g. southeastasia), meterName, priceType (Consumption|Reservation|DevTestConsumption), type
Examples:
  --filter "serviceName eq 'Azure Database for PostgreSQL' and armRegionName eq 'southeastasia' and armSkuName eq 'Standard_D2ds_v5' and priceType eq 'Consumption'"
  --filter "serviceName eq 'Azure Container Apps' and armRegionName eq 'southeastasia'"
  --filter "serviceName eq 'Azure Front Door Service' and skuName eq 'Standard'"
Output: { source, retrievedAt, query, count, items: [{ meterId, meterName, productName, skuName, armSkuName, armRegionName, unitOfMeasure, retailPrice, currencyCode, type, tierMinimumUnits, reservationTerm, effectiveStartDate }] }
`);
const currency = args.flags.currency ?? "USD";
const apiVersion = args.flags["api-version"] ?? "2023-01-01-preview";
const maxPages = Number(args.flags["max-pages"] ?? 5);
let url = `https://prices.azure.com/api/retail/prices?api-version=${encodeURIComponent(apiVersion)}&currencyCode='${encodeURIComponent(currency)}'&$filter=${encodeURIComponent(args.flags.filter)}`;
const items = [];
let pages = 0;
while (url && pages < maxPages) {
  const res = await fetch(url);
  if (!res.ok) fail(`Azure Retail Prices API returned ${res.status}: ${await res.text()}`);
  const body = await res.json();
  for (const it of body.Items ?? []) items.push({ meterId: it.meterId, meterName: it.meterName, productName: it.productName, skuName: it.skuName, armSkuName: it.armSkuName, serviceName: it.serviceName, armRegionName: it.armRegionName, location: it.location, unitOfMeasure: it.unitOfMeasure, retailPrice: it.retailPrice, unitPrice: it.unitPrice, currencyCode: it.currencyCode, type: it.type, tierMinimumUnits: it.tierMinimumUnits, reservationTerm: it.reservationTerm, effectiveStartDate: it.effectiveStartDate, isPrimaryMeterRegion: it.isPrimaryMeterRegion });
  url = body.NextPageLink;
  pages += 1;
}
writeOut(args.flags.out, { source: "Azure Retail Prices API", apiVersion, retrievedAt: nowIso(), query: { filter: args.flags.filter, currency }, count: items.length, truncated: Boolean(url), items });
