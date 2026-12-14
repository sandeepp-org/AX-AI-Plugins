# Approval gates and the audit ledger

Gates exist so that money is committed, infrastructure is changed and data is destroyed only after a named person has seen exactly what will happen. The ledger exists so that six months later anyone can reconstruct who approved what, against which version of which artefact, and what the outcome was.

## Gates

| Gate | When | What is approved | Minimum wording the approver must give |
|---|---|---|---|
| G1 | end of Phase 2 | the assumptions table in the requirements and capacity report | "I confirm the assumptions in requirements-and-capacity.md" (or corrections, then confirmation) |
| G2 | Phase 7 | architecture (model version), environments list, BOM totals per environment, architecture document | "I approve the architecture, the environments <list> and the BOM of <totals>" |
| G3 | end of Phase 8 | prerequisite findings and the protected-resources list; actions taken on Needs-action items | "I acknowledge the prerequisite findings and the protected resources" |
| G4 | Phase 10, once | templates and parameter files (by hash) | "I approve the implementation" |
| G5 | Phase 10, per environment | that environment's change preview | non-prod: "I approve deploying <env>"; prod / protected: typed `DEPLOY <ENV-NAME>` plus "I approve this change set/what-if/plan dated <date>" |
| G6 | lifecycle | update preview, rollback, recovery action, decommission | update/rollback as G5; decommission: typed `DECOMMISSION <ENV-NAME>` and an explicit statement on data stores: "retain" or "delete after final backup" |

An approval is valid only for the artefact hash it names. If `model.json`, a template, a parameter file or a preview changes after approval, the approval is void for the changed item; say so and re-seek it. Never infer approval from enthusiasm ("looks great, go ahead" covers G5 for a non-prod environment only if the preview was the last thing shown and the environment is named in your request or their reply; when in doubt, ask for the sentence).

The approver gives a name (and role if they wish). You cannot verify identity from a chat; you record what was stated, and the record says so.

## Asking for an approval

One message, in this order: what is being approved (artefact names and hashes, environment names, totals), what will happen when it is executed, what will *not* happen (protected resources untouched), the rollback path, the exact sentence requested. Do not bundle unrelated decisions into one approval, except the explicit fast path in `workflow.md` §Skipping where each gate is still named in the reply.

## Approval record

`deploy/approvals/NN-<gate>-<subject>.md` from `templates/approval-record.md`: sequence, gate, date-time (ISO 8601, with zone), approver as stated, artefacts with SHA-256, scope (environments), the verbatim approval text, conditions attached, and the ledger event id. Append the event with:

```
node <skill>/scripts/ledger.mjs append \
  --dir deploy/audit --type approval.recorded --gate G2 --actor "<name as stated>" \
  --summary "Architecture v3, environments dev,prod, BOM USD 1,240/month" \
  --ref deploy/architecture/model.json --ref deploy/architecture/architecture.md --ref deploy/bom/prod.bom.json
```

The script hashes every `--ref` file and stores the hashes in the event.

## Ledger

`deploy/audit/ledger.jsonl`, append-only, one JSON object per line:

```json
{"id":"evt-20261109T101200Z-7f3a","at":"2026-11-09T10:12:00Z","type":"approval.recorded","phase":7,"gate":"G2","actor":"A. Developer","summary":"...","refs":[{"path":"deploy/architecture/model.json","sha256":"..."}],"data":{}}
```

Event types: `engagement.started`, `phase.completed`, `assumption.recorded`, `decision.recorded` (architecture choices and feedback outcomes, with reason), `capability.gap` (provider cannot do X in region Y; alternative chosen), `bom.generated`, `document.updated`, `approval.recorded`, `approval.voided`, `prerequisite.finding`, `templates.generated`, `preview.generated`, `deployment.started`, `deployment.completed`, `deployment.failed`, `verification.completed`, `rollback.executed`, `decommission.executed`, `note`.

Record events as they happen, not in a batch at the end: a session that ends abruptly must still leave an accurate trail. `ledger.mjs verify --dir deploy/audit` re-hashes every referenced file and reports which approvals are still valid; run it when resuming.

## What the ledger never contains

Secret values, credentials, full command output (reference the report file instead), and anything the user asked to keep out of the record (note that an omission was requested, without the content).
