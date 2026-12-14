# Provider adapter contract

An adapter is a reference file `references/providers/<provider>.md` (plus a pricing script `scripts/price-<provider>.mjs`) that answers one question for each capability below: "how is this done natively on this provider". The core never contains provider knowledge; the adapter never changes the workflow or the gates.

## Required sections, in this order

1. **Native technology and tooling** — the provisioning language (CloudFormation, Bicep/ARM, …), the CLI/SDK, the official MCP tooling if any, the lint/validation tools, versions assumed. State explicitly which cross-cloud frameworks are excluded.
2. **Account and identity validation** — commands that show who the caller is, which account/subscription/project, and how to check permissions read-only. Credentials come from the CLI's own credential chain; never ask for or print keys.
3. **Region and zone discovery** — commands to list regions, zones, and the availability of a specific service/SKU in a region.
4. **Capability validation** — how to confirm each requirement kind in `architecture-model.md` is available in the target region (engine versions, instance classes, managed TLS, private connectivity, WAF, managed secret store, log retention limits). What to do when a capability is missing: the core protocol (explain, alternatives, implications, confirm) with the provider's usual substitutes.
5. **Service mapping** — requirement kind → native service choices, with the default and when to choose another; sizing translation from the capacity numbers to the provider's classes.
6. **Pricing integration** — the official pricing service, its identifiers (SKU/usage type/meter/service id), the script usage, known pitfalls (region naming in the price list, OS/licence filters, tiers).
7. **Infrastructure inspection** — read-only commands to inventory existing resources by type, name and tag, and to detect naming conflicts and organisational guardrails.
8. **Template conventions** — layering, file layout under `deploy/<provider>/`, naming, tagging, parameter files per environment, how secrets are referenced (never embedded), retention and deletion protection, cross-layer references, size limits.
9. **Validation and lint** — native commands.
10. **Change preview** — the native preview mechanism, how to save it and execute exactly it later.
11. **Provisioning and status** — create/update commands, waiting, status polling, failure states and their meaning, expected durations.
12. **Rollback and recovery** — what the provider does automatically, how to redeploy a previous version, snapshot-before-change for data stores.
13. **Resource inventory** — list everything owned by a deployment record (by native stack identity and by tag).
14. **Decommissioning** — ordered teardown with retention honoured, orphan detection.
15. **Existing-resource protection mechanisms** — provider features that prevent accidental modification (stack policies, deny assignments, deletion protection, locks).
16. **Known limits and gotchas** — the things that waste an afternoon.

## Capability validation protocol (shared)

For each requirement in the model that depends on a provider capability:

1. Check with a real command or API call in the target region; record the result as `capability.gap` only if missing.
2. If missing: explain the limitation in one sentence; list supported alternatives (another region, another service, a different HA mode, a self-managed option) with their architecture and cost implications; recommend one; obtain the user's confirmation; update the model; record `decision.recorded`.

Never silently downgrade a requirement.

## Adding a provider

1. Copy this contract into `providers/<name>.md` and fill every section with that provider's native answers. Where a section genuinely does not apply, say so and why.
2. Write `scripts/price-<name>.mjs` following the shape of the existing pricing scripts: arguments in, JSON with `retrievedAt`, `source`, `query`, `items[]` out; no dependencies beyond Node and the provider's CLI.
3. Add the provider's `name` to the `provider.name` enum in `schemas/architecture-model.schema.json` and to the provider table in `SKILL.md`.
4. Run the skill's evals with a prompt that names the new provider.

The core workflow files do not change.
