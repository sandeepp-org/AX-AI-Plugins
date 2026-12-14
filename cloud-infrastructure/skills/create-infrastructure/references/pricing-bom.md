# Pricing and the Bill of Materials

The BOM turns the model and the capacity plan into a monthly cost the organisation can approve. Its credibility rests on two things: every quantity has a formula the reader can check, and every unit price has a source the reader can open. A wrong number here is an approval obtained under false pretences, so an honest "unverified" always beats a confident guess.

## Sources, in order of preference

| Provider | Official programmatic source | Shareable estimate |
|---|---|---|
| AWS | Price List Query API (`aws pricing get-products`, endpoints in us-east-1 / eu-central-1 / ap-south-1; covers all regions) and the Bulk API offer files | AWS Pricing Calculator (calculator.aws), saved estimate link |
| Azure | Azure Retail Prices API (`https://prices.azure.com/api/retail/prices`, no auth, OData filters, `currencyCode`) | Azure Pricing Calculator, saved estimate link |
| Google Cloud | Cloud Billing Catalog API (`cloudbilling.googleapis.com/v1/services`, `/services/{id}/skus`; API key or access token) | Google Cloud Pricing Calculator, saved estimate link |
| Other | the provider's documented pricing API; else its published price pages with the URL and date | – |

`scripts/price-aws.mjs`, `price-azure.mjs`, `price-gcp.mjs` query these and write the raw response plus `retrievedAt` to `deploy/bom/evidence/<line-id>.json`. Reference the evidence file on the BOM line. A calculator link is a convenience for the reader and does not replace per-line evidence, because a link's contents can change.

If the pricing service cannot be reached in the session (no network, no credentials, service down): record the attempt and its error, mark the line *Unverified*, and tell the user before G2 that N lines are unverified and what would verify them. Never substitute a remembered number without the flag.

## Building the BOM

1. **Enumerate lines** per environment from `model.json`. Use the coverage checklist below; missing lines are the usual source of 20–40 % underestimates.
2. **Quantity** from `capacity` and the environment overrides, with the formula on the line (`730 h × 2 instances`, `38 GiB × 1.3 headroom`).
3. **Unit price** from the pricing service for the exact SKU, region, OS/licence, tenancy, tier and currency the design uses. Record the SKU/meter identifiers returned.
4. **Commitment** is on-demand by default. Reserved/savings plans/committed-use are shown as a separate *optional* table with the break-even, never baked into the baseline.
5. **Free tiers** are excluded from the baseline (they expire or do not apply to organisations); mention them in a note if relevant.
6. **Totals** are computed by `scripts/render-bom.mjs` from `bom/<env>.bom.json`, never typed by hand.
7. **Sensitivity**: show the total at the stated load and at 2× load for the lines that scale (compute, egress, requests, logs).
8. **Accuracy statement**: "Estimate from the provider's list prices on <date>; actual bills vary with usage, taxes, currency and negotiated discounts. Expected accuracy ±20 % at the stated assumptions."

## Coverage checklist

Compute hours · load balancer hours and capacity units/rules · NAT or egress gateway hours and per-GB processing · public IP addresses · container registry storage · database instance hours · database storage, provisioned IOPS/throughput, backup storage beyond the free allowance · standby/replica instance hours · cache node hours · object storage GB-month, request counts, early-deletion/retrieval fees for cold tiers · data transfer out to internet, between zones, between regions · CDN egress and requests · DNS zones and queries · certificates (usually free from the provider's CA; say so) · WAF rules and requests · secret store secrets and API calls · log ingestion, storage and query · metrics (custom), alarms, dashboards · tracing ingestion · backup vault storage · key management keys and requests · messaging requests · scheduled function invocations · support plan (only if requested) · any third-party marketplace item.

## `bom/<env>.bom.json`

```json
{
  "environment": "prod",
  "provider": "aws",
  "region": "ap-southeast-1",
  "currency": "USD",
  "generatedAt": "2026-11-09",
  "assumptions": ["730 hours per month", "peak RPS 80, average 13", "egress 120 GiB/month"],
  "lines": [
    {
      "id": "compute-api",
      "category": "Compute",
      "description": "API service, 2 vCPU / 4 GiB, 2 instances",
      "sku": "<exact SKU/usage type/meter from the pricing response>",
      "quantity": 1460, "unit": "hour", "quantityFormula": "730 h × 2 instances",
      "unitPrice": 0.0000, "unitPriceSource": "Price List API", "evidence": "evidence/compute-api.json", "retrievedAt": "2026-11-09",
      "verified": true,
      "scalesWithLoad": true,
      "notes": ""
    }
  ],
  "optionalCommitments": [ { "description": "1-year no-upfront reservation on the API instances", "monthlySaving": 0.0, "evidence": "evidence/..." } ],
  "calculatorLink": null
}
```
`render-bom.mjs` writes `bom/<env>.md` with the lines grouped by category, subtotals, total, the unverified count and the 2×-load column. Unit prices above are placeholders for the shape only; the script refuses to render a line marked `verified: true` that has no `evidence` path.

## Presenting the BOM

Lead with the monthly total per environment and the grand total; then the top five lines by cost; then the unverified lines and what would verify them; then the optional commitments; then the sensitivity. Keep the per-line table in the document, not in the chat message. Ask whether the numbers fit the budget stated in Group 1; if not, go back to Phase 3 with concrete reductions (smaller class, single zone in UAT, shorter log retention, scheduled stop in non-prod) and their risk.
