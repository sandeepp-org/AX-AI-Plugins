# Running on the Aatmix platform

Read this file first, and whole, whenever the Aatmix platform loaded this skill: the run's message lists
"Infrastructure facts" (the environment, its attempt, the approved `DARCH` version, the gates) and names the
`create-infrastructure` skill. It replaces the `deploy/` folder, the approval files, the ledger and the chat
conversation of the rest of this skill. The engineering in the other files still applies: the capacity formulas, the
pricing rules, the provider adapters, the security defaults, the preview-before-apply rule.

Every rule below is how the platform's code behaves, not a preference.

## What the platform keeps and what a person sees

The run's workspace is a read-only checkout of the delivery code. Nothing in it is committed, and it is gone when the
run ends. **A file under `deploy/` is seen by no one.** Only what goes through a tool is kept:

| You send | The platform keeps | A person sees |
|---|---|---|
| `infrastructure_plan_save` `planFile` | Only its fingerprint (sha-256 of the bytes). The bytes are not kept | The first 12 characters of the fingerprint, in each gate question |
| `infrastructure_plan_save` `summary` (2,000 characters) | The summary | The setup report `DSR`, under saved plans, as this attempt's entry |
| `infrastructure_plan_save` `viewFile` (UTF-8, 1 MB) | The first 200,000 characters, as the next version of the environment's plan document `IPLAN-<environment id>` | **The first 3,000 characters** in the `preview` gate's question, inside a code block (plain text, Markdown is not drawn), and the whole document sent along with that question |
| `infrastructure_gate_ask` `summary` (2,000 characters) | The question | The question in the Exchange, as Markdown, in the platform's own words around your summary |
| `infrastructure_result_record` | Result, message (8,000 characters), address, resources, output names | `DSR`, under infrastructure results: one entry of **2,000 characters in all** — "Result: … " then your message, then the resources, then the outputs. On a partial or failed result the person is also shown the first 2,000 characters of the message in a code block |
| `environment_set` | The variable, sealed when it is a secret | Its name on the Environments tab |

Every text is passed through the platform's secret redaction before it is kept or shown.

So: the first 3,000 characters of the view are what the approver reads in the question, and the first lines of the
result message are the whole result. Write for those limits. The rest of a view is one click away, in the plan
document sent along with the preview gate.

## Where each document goes

| Standalone document | On the platform | Written by |
|---|---|---|
| `analysis/application-analysis.md` | `DSR`, findings (each fact verified or assumed, with its source) | the discover step, before this one: read it |
| `requirements/…`, `architecture/options.md`, `architecture/model.json` | `DARCH`: the environments table, targets, methods, the repository order | the create step: read it |
| `bom/<env>.md` | `DARCH`: monthly cost per environment from public list prices, with the time they were read | the create step; this step repeats this environment's cost in the `architecture` gate |
| Architecture diagram (`.drawio`, `.png`) | `DARCH`: a fenced `mermaid` block. No draw.io file, no image | the create step |
| `approvals/NN-*.md` | The gates | this step |
| `reports/<date>-prerequisites.md` | The `findings` gate's summary | this step |
| `reports/<date>-<env>-preview.md` | The top of the plan view | this step |
| Native templates and parameter files | Inside the plan file, and after the change list in the view, which the plan document `IPLAN-<environment id>` keeps whole | this step |
| `<provider>/deployments/<env>.deployment.json` | `infrastructure_result_record`: result, address, resources, output names | this step |
| Verification and final reports | The result's `message` | this step |
| `audit/ledger.jsonl` | Not written: the platform records each plan, gate answer, ticket and result | the platform |
| Secret and output values | `environment_set`, naming this environment; a credential by `valueFile` | this step |

You cannot write `DARCH` or `DSR` in this step: the platform writes this attempt's two `DSR` entries itself from your
plan summary and your result.

## Which phases run in this step

Phases 1 to 7 are done and approved before this step. Do not repeat the analysis, the consultation, the option
comparison or the pricing of the whole project. If `DARCH` is wrong or lacks what this environment needs, say so in
the `assumptions` gate's summary; the person answers Request changes.

This run covers **one environment**, the one the message names, in this order:

1. **Access.** List the environment's variables with `environment_list` (names only). When an access the provider
   needs is missing, stop before planning and submit `access-missing` with the variable names. Never ask for access.
2. **Phase 8, prerequisites**, read only.
3. **Phase 9, templates**, for this environment only, following the provider adapter.
4. **Phase 10, preview**: the provider's own (change set, what-if).
5. **Save the plan** (`infrastructure_plan_save`) and keep the fingerprint.
6. **Ask the gates** in one round, then end the turn. You are resumed with the answers.
7. With every gate approved: **ticket** (`infrastructure_apply_ticket`), **apply** (Phase 11), **verify** (Phase 12),
   **record** (`infrastructure_result_record`), write the outputs (`environment_set`), then submit the step result.
   From the ticket to the record, never end the turn and never ask anything: a run that ends holding the ticket is
   recorded failed with an unknown outcome, and the next run plans and asks every gate again.

Saving a plan again before the ticket replaces it and voids every gate already answered. After the ticket no plan can
be saved. A retry (attempt 2 or later) is a new plan; earlier approvals do not count.

## Tools in the run

The sandbox carries the AWS CLI and the Azure CLI, and the run may reach the installation's AWS cloud tools. It carries
no Google Cloud CLI and no Terraform. Check a tool with `command -v` before you plan around it, and name a missing one
in the `assumptions` gate instead of installing it.

## The plan file

The platform fingerprints the plan file's bytes, and `infrastructure_result_record` hashes the file again: any other
bytes are refused ("This is not the approved plan."). So the plan file is one self-contained bundle you write, at most
8 MB, at a path inside the workspace, for example `plan/<environment>.plan.json`:

```json
{
  "environment": "<name>",
  "provider": "<aws | azure>",
  "preview": "<the provider's preview id, e.g. the change set's ARN>",
  "commands": ["<the exact apply commands, in order>"],
  "files": { "<path>": "<the whole text of each template and parameter file>" }
}
```

Apply from the files in the bundle, with its commands, in their order, and nothing else. Do not touch the file between
the save and the result. No secret value goes in it.

Design the environment as one deployable unit (one stack or one deployment, with nested templates or modules), so one
preview shows every change. When the provider cannot preview a part before an earlier part exists, name that part in
the view's change list as "not previewed" with the change read from its template.

## The plan view

Write it from `templates/aatmix-plan-view.txt`. It is plain text, because it is shown in a code block.

- **The first 3,000 characters carry the whole decision**: what is applied where, the counts, and every change on one
  line each. When the lines do not fit, group them by resource type with a count per type, and name every replace and
  every remove on its own line anyway.
- After that, read in the plan document: the rollback path, the access used (variable names), and each template and parameter
  file in full.
- Names and addresses only: no secret value, key or connection string.

## The plan summary

`infrastructure_plan_save`'s `summary` becomes this attempt's line in `DSR`. In at most 2,000 characters, readable by
itself: the environment and provider, the counts of add, modify, replace and remove, the monthly cost, and the preview
it was read from.

## The gates

One `infrastructure_gate_ask` per gate, all in one round. The platform writes the question around your summary; each
question offers Approve and Request changes. Each summary is at most 2,000 characters, may use Markdown, and must be
readable without the others.

| Gate | This skill's gate | Your summary | Sent along |
|---|---|---|---|
| `assumptions` | G1 | Every assumption this plan rests on, each with what happens if it is wrong; a missing tool; anything `DARCH` lacks | – |
| `architecture` | G2 | This environment's part of `DARCH`: its resources by layer and its monthly cost, with the price source and the time read | `DARCH` |
| `findings` | G3 | What already exists in the target and is reused or left as it is, the quotas and limits checked, and what could not be checked | `DSR` |
| `preview` | G4 and G5 | The counts, every replace or remove by name, and the rollback path. The first 3,000 characters of the view follow it | `DSR` |
| `typed-confirmation` | Production's typed approval | Production only. The person types `DEPLOY <NAME>`; your summary is not shown, so put nothing there the person must read | – |

A gate answered Request changes: change the plan, save it again and ask every gate again for the new plan.

## The result

Call `infrastructure_result_record` with the ticket and the same plan file:

- `result`: `succeeded`, `partial` or `failed`, as the provider's own status says. Only `succeeded` marks the
  environment ready; on the other two the platform asks the person: retry, stop, or record as made outside Aatmix.
- `address`: the environment's address.
- `resources` (200 at most): each with `made`, `reused`, `skipped` or `half-made`. Never delete or clean up one.
- `outputNames`: the names the application needs; write each value with `environment_set`.
- `message`: from `templates/aatmix-result-message.txt`, plain text. Keep the part a person must read within the
  first 1,000 characters: the entry in `DSR` is cut at 2,000 with the resources and outputs after it. On a failure the
  provider's own error comes first, word for word.

Then submit the step result with the same outcome you recorded; another outcome is refused.
