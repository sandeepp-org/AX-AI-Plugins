#!/usr/bin/env node
// Validate deploy/architecture/model.json against schemas/architecture-model.schema.json and the cross-field rules
// the schema cannot express. Exit 0 when valid, 2 when not.
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { parseArgs, readJson, usage, validate } from "./_lib.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const args = parseArgs(process.argv.slice(2));
if (args.flags.help || args._.length === 0) usage(`
Usage: node validate-model.mjs <path/to/model.json> [--schema <path>]
Checks the shared architecture model against the skill's schema and the cross-field rules:
  - every components[].dependsOn entry names an existing dataStores.<name> or components.<name>
  - every environments[].overrides key names an existing component / data store
  - HA tiers (availability.slaTarget >= 99.9) have zones >= 2 and min scaling >= 2 for public http-services in prod
  - rpoMinutes <= 60 requires pointInTimeRecovery on relational stores
  - no data store is public without an allow-list
`);

const modelPath = resolve(args._[0]);
const schemaPath = resolve(args.flags.schema ?? resolve(here, "../schemas/architecture-model.schema.json"));
const model = readJson(modelPath);
const schema = readJson(schemaPath);
const errors = validate(schema, model);

const componentNames = new Set((model.components ?? []).map((c) => c.name));
const storeNames = new Set((model.dataStores ?? []).map((s) => s.name));
for (const c of model.components ?? []) {
  for (const dep of c.dependsOn ?? []) {
    const [kind, name] = dep.split(".");
    const ok = (kind === "dataStores" && storeNames.has(name)) || (kind === "components" && componentNames.has(name));
    if (!ok) errors.push(`components.${c.name}.dependsOn: "${dep}" does not name an existing dataStores.<name> or components.<name>`);
  }
}
for (const env of model.environments ?? []) {
  for (const name of Object.keys(env.overrides?.components ?? {})) if (!componentNames.has(name)) errors.push(`environments.${env.name}.overrides.components.${name}: unknown component`);
  for (const name of Object.keys(env.overrides?.dataStores ?? {})) if (!storeNames.has(name)) errors.push(`environments.${env.name}.overrides.dataStores.${name}: unknown data store`);
}
const sla = model.availability?.slaTarget ?? 0;
if (sla >= 99.9) {
  if ((model.availability?.zones ?? 1) < 2) errors.push(`availability.zones: SLA ${sla}% needs at least 2 zones`);
  const prodEnvs = (model.environments ?? []).filter((e) => e.kind === "prod");
  for (const c of (model.components ?? []).filter((x) => x.kind === "http-service" && x.exposure !== "none")) {
    for (const env of prodEnvs) {
      const min = env.overrides?.components?.[c.name]?.scaling?.min ?? c.scaling?.min ?? 0;
      if (min < 2) errors.push(`components.${c.name}: SLA ${sla}% needs scaling.min >= 2 in environment "${env.name}" (found ${min})`);
    }
  }
  for (const s of (model.dataStores ?? []).filter((x) => x.kind === "relational")) {
    for (const env of prodEnvs) {
      const ha = env.overrides?.dataStores?.[s.name]?.highAvailability ?? s.highAvailability;
      if (ha === "none") errors.push(`dataStores.${s.name}: SLA ${sla}% needs highAvailability != none in environment "${env.name}"`);
    }
  }
}
if ((model.availability?.rpoMinutes ?? Infinity) <= 60) {
  for (const s of (model.dataStores ?? []).filter((x) => x.kind === "relational" && !x.backup?.pointInTimeRecovery)) errors.push(`dataStores.${s.name}: RPO <= 60 min needs backup.pointInTimeRecovery`);
}
for (const s of model.dataStores ?? []) if (s.access === "public") errors.push(`dataStores.${s.name}: access "public" is not allowed; use private-only or public-with-allowlist with a documented reason`);

if (errors.length === 0) {
  process.stdout.write(`valid: ${modelPath} (model version ${model.provenance?.modelVersion ?? "?"}, ${componentNames.size} components, ${storeNames.size} data stores, ${(model.environments ?? []).length} environments)\n`);
  process.exit(0);
}
process.stdout.write(`invalid: ${modelPath}\n${errors.map((e) => `  - ${e}`).join("\n")}\n`);
process.exit(2);
