// Shared helpers for the ax-skills-cloud-deployment scripts. Node 20+, no dependencies.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export const parseArgs = (argv) => {
  const args = { _: [], flags: {} };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith("--")) { args._.push(a); continue; }
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) { args.flags[key] = true; continue; }
    if (args.flags[key] === undefined) args.flags[key] = next;
    else if (Array.isArray(args.flags[key])) args.flags[key].push(next);
    else args.flags[key] = [args.flags[key], next];
    i += 1;
  }
  return args;
};

export const asList = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

export const sha256File = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");

export const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));

export const writeOut = (path, data) => {
  if (!path) { process.stdout.write(`${JSON.stringify(data, null, 2)}\n`); return; }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);
  process.stderr.write(`wrote ${path}\n`);
};

export const nowIso = () => new Date().toISOString();

export const fail = (message, code = 1) => { process.stderr.write(`error: ${message}\n`); process.exit(code); };

export const usage = (text) => { process.stdout.write(`${text.trim()}\n`); process.exit(0); };

// Minimal JSON Schema (2020-12 subset) validator: type, required, properties, items, enum, pattern,
// minimum, maximum, minLength, minItems, additionalProperties(boolean). Enough for the skill's own schemas.
export const validate = (schema, value, path = "$", errors = []) => {
  const types = asList(schema.type);
  if (types.length > 0) {
    const actual = value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
    const ok = types.some((t) => (t === "integer" ? Number.isInteger(value) : t === "number" ? typeof value === "number" : t === actual));
    if (!ok) { errors.push(`${path}: expected ${types.join("|")}, got ${actual}`); return errors; }
  }
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${path}: "${value}" not in [${schema.enum.join(", ")}]`);
  if (typeof value === "string") {
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) errors.push(`${path}: "${value}" does not match ${schema.pattern}`);
    if (schema.minLength !== undefined && value.length < schema.minLength) errors.push(`${path}: shorter than ${schema.minLength}`);
  }
  if (typeof value === "number") {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${path}: ${value} < minimum ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${path}: ${value} > maximum ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) errors.push(`${path}: fewer than ${schema.minItems} items`);
    if (schema.items) value.forEach((item, i) => validate(schema.items, item, `${path}[${i}]`, errors));
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const key of schema.required ?? []) if (!(key in value)) errors.push(`${path}: missing required "${key}"`);
    for (const [key, sub] of Object.entries(schema.properties ?? {})) if (key in value) validate(sub, value[key], `${path}.${key}`, errors);
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) if (!(key in (schema.properties ?? {}))) errors.push(`${path}: unexpected property "${key}"`);
    }
  }
  return errors;
};
