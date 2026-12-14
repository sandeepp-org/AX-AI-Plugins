# Running on the Aatmix platform

Read this file first, and whole, whenever the Aatmix platform loaded this skill (the run's message names the
`create-infrastructure` skill and lists "Infrastructure facts"). It replaces the `deploy/` folder, the approval files,
the ledger and the chat conversation of the rest of this skill. The engineering in the other files still applies:
the capacity formulas, the pricing rules, the provider adapters, the security defaults, the preview-before-apply rule.

## Why the standalone layout does not work here

- The run's workspace is a read-only checkout. Nothing you write in it is committed, and it is discarded when the run
  ends. **A file under `deploy/` is seen by no one.**
- People read the work in three places only: the gate questions in the Exchange, the saved plan's view, and the
  recorded result. The deployment plan `DARCH` and the setup report `DSR` are the project's standing documents.
- There is no chat. A person answers a gate; nobody answers a free question during this step.

So every document this skill names has one home on the platform, below. A document with no home is not written.

## Where each document goes

| Standalone document | On the platform | Written by |
|---|---|---|
| `analysis/application-analysis.md` | `DSR`, section `findings` (each fact verified or assumed, with its source) | the discover step, before this one: read it |
| `requirements/requirements-and-capacity.md`, `architecture/options.md`, `architecture/model.json` | `DARCH`: environments table, sizing with its formulas, the option chosen and why | the create step, before this one: read it |
| `bom/<env>.md` | `DARCH`: monthly cost per environment, each line with its price source and the time it was read | the create step; this step repeats this environment's lines in the plan view |
| Architecture diagram (`.drawio`, `.png`) | `DARCH`: a fenced `mermaid` block. No draw.io file, no image | the create step |
| `approvals/NN-*.md` | The gates: `infrastructure_gate_ask` | this step |
| `reports/<date>-prerequisites.md` | The `findings` gate's summary, and section 4 of the plan view | this step |
| Native templates and parameter files | Section 8 of the plan view, in full, and inside the plan file | this step |
| `reports/<date>-<env>-preview.md` | The plan view (`viewFile` of `infrastructure_plan_save`), shown at the `preview` gate | this step |
| `<provider>/deployments/<env>.deployment.json` | `infrastructure_result_record`: result, address, every resource with its outcome, output names | this step |
| `reports/<date>-<env>-verification.md`, final report | The `message` of `infrastructure_result_record` | this step |
| `audit/ledger.jsonl` | Nothing to write: the platform records every plan, gate answer, ticket and result itself | the platform |
| Secret and output values | `environment_set` with `valueFile`, by name. Never in a view, a summary, a message or a result | this step |

Working files (templates, the plan file, the view file, pricing evidence) may sit anywhere in the workspace while the
run lasts. They are scratch: what must outlive the run goes through a tool.

## Which phases run in this step

Phases 1 to 7 are done before this step and are approved in `DARCH`: do not repeat the analysis, the consultation, the
option comparison or the pricing of the whole project, and never change `DARCH` here. If `DARCH` is wrong or lacks what
this environment needs, say so in the `assumptions` gate's summary; the person answers Request changes.

This run covers **one environment**, the one Run details names:

1. **Phase 8, prerequisites**, read only, with the access in the environment's variables. A missing access ends the run
   with `access-missing` and the variable names; it is never asked for.
2. **Phase 9, templates**, for this environment only, following the provider adapter.
3. **Phase 10, preview**, the provider's own (change set, what-if, reconcile plan).
4. **Save the plan**, then **ask the gates** in one round, then end the turn.
5. On resume with every gate approved: **ticket, apply (Phase 11), verify (Phase 12), record the result**, without
   ending the turn in between.

A retry (attempt 2 or later) makes a new plan; earlier approvals do not count.

## The plan file

`infrastructure_plan_save` takes one file, and the platform fingerprints its bytes. The apply must use exactly those
bytes, so the plan file is one self-contained bundle you write, `plan/<environment>.plan.json`:

```json
{
  "environment": "<name>",
  "provider": "<aws | azure | gcp>",
  "preview": "<the provider's preview id, e.g. the change set's ARN>",
  "commands": ["<the exact apply commands, in order>"],
  "files": { "<path>": "<the whole text of each template and parameter file>" }
}
```

Apply from the files in the bundle, with the commands in the bundle, in their order. Do not change the file between
`infrastructure_plan_save` and `infrastructure_result_record`: the result re-hashes it and another plan is refused.

Design the environment as one deployable unit (one stack or one deployment, with nested templates or modules), so that
one preview shows every change. When the provider cannot preview a later part before an earlier part exists, list that
part in the view under "Not previewed" with the change you expect, read from the template.

## The plan view

The view file is the one document the approver reads at the `preview` gate. Write it from
`templates/aatmix-plan-view.md`, as plain Markdown, complete on its own: the approver has no other file.

- The platform keeps the first 200,000 characters. Keep the order of the template, so a cut can only reach the
  templates at the end, and say in section 1 when the templates are longer than what fits.
- Names and addresses only. No secret value, key or connection string; the platform also redacts the view.

## The gates

One `infrastructure_gate_ask` per gate, all in one round, each `summary` at most 2,000 characters and readable without
the others:

| Gate | This skill's gate | The summary says |
|---|---|---|
| `assumptions` | G1 | Every assumption this plan rests on, each with what happens if it is wrong |
| `architecture` | G2 | This environment's part of `DARCH` (its version), the resources by layer, and its monthly cost with the price source and date |
| `findings` | G3 | What already exists in the target and is left untouched, quotas and limits checked, and what could not be checked |
| `preview` | G4 and G5 | Counts of add, modify, replace and remove; every replace or remove named; the rollback path. The saved view is shown with it |
| `typed-confirmation` | Production's typed approval | Production only: what is deployed where; the person types the confirmation |

A gate answered Request changes: change the plan, save it again and ask every gate again for the new plan.

## The result

Call `infrastructure_result_record` with the ticket and the same plan file:

- `result`: `succeeded`, `partial` or `failed`, as the provider's own status says.
- `address`: the environment's address.
- `resources`: every resource with `made`, `reused`, `skipped` or `half-made`. Nothing is deleted or cleaned up.
- `outputNames`: the names the application needs; each value goes through `environment_set`.
- `message` (at most 8,000 characters): the verification, written from `templates/aatmix-result-message.md`. Each check
  shows its command and a short excerpt of the real output, or "Not verified" with the reason. On a failure it starts
  with the provider's own error, word for word.
