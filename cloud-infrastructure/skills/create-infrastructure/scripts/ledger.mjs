#!/usr/bin/env node
// Append-only audit ledger: deploy/audit/ledger.jsonl. `append` records an event with the sha256 of every --ref file;
// `verify` re-hashes the referenced files of approval events and reports which approvals are still valid; `list` prints events.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { randomBytes } from "node:crypto";
import { parseArgs, asList, sha256File, nowIso, usage, fail } from "./_lib.mjs";

const args = parseArgs(process.argv.slice(2));
const cmd = args._[0];
if (args.flags.help || !cmd) usage(`
Usage:
  node ledger.mjs append --dir deploy/audit --type <event.type> --summary "<text>" [--phase N] [--gate G2] [--actor "<name>"] [--ref <file>]... [--data '<json>']
  node ledger.mjs verify --dir deploy/audit            # re-hash refs of approval.recorded events; report valid / stale
  node ledger.mjs list   --dir deploy/audit [--type <event.type>] [--last N]
Event types: engagement.started phase.completed assumption.recorded decision.recorded capability.gap bom.generated document.updated
  approval.recorded approval.voided prerequisite.finding templates.generated preview.generated deployment.started deployment.completed
  deployment.failed verification.completed rollback.executed decommission.executed note
Refs are hashed relative to the current working directory; the ledger stores the path as given.
`);
const dir = resolve(args.flags.dir ?? "deploy/audit");
const file = join(dir, "ledger.jsonl");
const readEvents = () => (existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

if (cmd === "append") {
  const type = args.flags.type;
  const summary = args.flags.summary;
  if (!type || !summary) fail("--type and --summary are required");
  const refs = asList(args.flags.ref).map((p) => { if (!existsSync(p)) fail(`ref not found: ${p}`); return { path: p, sha256: sha256File(p) }; });
  const at = nowIso();
  const event = {
    id: `evt-${at.replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z")}-${randomBytes(2).toString("hex")}`,
    at, type,
    phase: args.flags.phase !== undefined ? Number(args.flags.phase) : undefined,
    gate: args.flags.gate, actor: args.flags.actor, summary, refs,
    data: args.flags.data ? JSON.parse(args.flags.data) : {},
  };
  mkdirSync(dir, { recursive: true });
  appendFileSync(file, `${JSON.stringify(event)}\n`);
  process.stdout.write(`${event.id}\n`);
} else if (cmd === "verify") {
  const events = readEvents();
  const voided = new Set(events.filter((e) => e.type === "approval.voided").map((e) => e.data?.voids).filter(Boolean));
  let stale = 0;
  for (const e of events.filter((x) => x.type === "approval.recorded")) {
    const changed = e.refs.filter((r) => !existsSync(r.path) || sha256File(r.path) !== r.sha256).map((r) => r.path);
    const status = voided.has(e.id) ? "voided" : changed.length ? "STALE" : "valid";
    if (status === "STALE") stale += 1;
    process.stdout.write(`${status.padEnd(6)} ${e.id} ${e.gate ?? ""} ${e.actor ?? ""} — ${e.summary}${changed.length ? ` (changed: ${changed.join(", ")})` : ""}\n`);
  }
  const last = events.filter((e) => e.type === "phase.completed").at(-1);
  process.stdout.write(`events: ${events.length}; last completed phase: ${last ? `${last.phase} (${last.at})` : "none"}; stale approvals: ${stale}\n`);
  process.exit(stale ? 3 : 0);
} else if (cmd === "list") {
  let events = readEvents();
  if (args.flags.type) events = events.filter((e) => e.type === args.flags.type);
  if (args.flags.last) events = events.slice(-Number(args.flags.last));
  for (const e of events) process.stdout.write(`${e.at} ${e.type.padEnd(22)} ${e.gate ?? ""} ${e.summary}\n`);
} else fail(`unknown command "${cmd}"`);
