# Workflow reference

Provider-neutral detail for every phase. Each phase states its entry criteria, the work, the deliverable, the exit criteria and the ledger events to append (`scripts/ledger.mjs`). Read the section for the phase you are entering; do not try to hold the whole file in mind.

Contents: Resumption · Phase 1 · Phase 2 · Phase 3 · Phase 4 · Phase 5 · Phase 6 · Phase 7 · Phase 8 · Phase 9 · Phase 10 · Phase 11 · Phase 12 · Phase 13 · Skipping and re-entering phases

## Resumption

When `deploy/audit/ledger.jsonl` exists:

1. Read it. The last `phase.completed` event tells you where the engagement stands; `approval.recorded` events tell you which gates are open or closed; `deployment.completed` events tell you what exists.
2. Compare the hash of each approved artefact with the file on disk (`scripts/ledger.mjs verify`). A changed artefact invalidates its approval: say so and re-seek it.
3. Tell the user, in five lines or fewer, where things stand and what the next step is. Then continue.

When the user wants to deploy a *new environment* for an application that already has a model, skip to Phase 4 for that environment, then Phases 5, 7 (BOM and environment approval), 8, 9 (parameters only, templates unchanged unless the model changed), 10, 11, 12.

## Phase 1 — Application analysis

**Entry:** access to the codebase (or an honest statement that only part of it is accessible).

**Work.** Walk the repository with the intent of answering "what does this need to run, and what will break it in the cloud". Check, in roughly this order, and cite the file for each finding:

- Package manifests, lock files, language and runtime versions (`engines`, `.nvmrc`, `pyproject`, `go.mod`, `*.csproj`, `pom.xml`, Gemfile). → runtime image, build steps.
- Entry points and process model: one process or several (API, worker, scheduler, websocket server)? Does anything hold in-memory state across requests (sessions, caches, uploaded files on disk, SQLite)? Each of these decides whether horizontal scaling is possible.
- HTTP framework, ports, base paths, health or readiness endpoints, graceful-shutdown handling.
- Real-time: websockets, SSE, long polling → sticky sessions or a pub/sub backbone.
- Auth: own passwords/JWT, OIDC provider, SAML, API keys → secret names, identity provider dependencies, cookie domain constraints.
- Data: ORM, migrations, engine and version, extensions required (PostGIS, pgvector), connection pooling, read/write split, size hints in seed data or docs.
- Cache and queues: Redis/Memcached use, job libraries, cron definitions, outbox tables, polling jobs.
- Files: upload handling, storage abstraction, local disk writes, signed URLs, image processing.
- Integrations: outbound HTTP clients, SDKs (email, SMS, push, payments, maps, AI model APIs) → egress, API keys, webhooks needing public inbound URLs.
- Configuration: `.env*.example`, config modules, feature flags, which variables are secrets (names only; never open or print a real `.env`).
- Build: Dockerfile(s), multi-stage, base images, build args, static asset build, SSR vs static front-end, mobile apps that need a public API host.
- CI/CD: workflows, pipelines, deploy scripts, existing infrastructure definitions (anything in `infra/`, `deploy/`, `cloudformation/`, `bicep/`, `k8s/`).
- Observability: logging library and format (JSON?), metrics endpoints, tracing SDKs, error reporting.
- Tests and load: existing load tests or benchmark results that can anchor capacity.
- Licensing or compliance notes in docs.

Never print a secret value, even if a file contains one. If a committed secret is found, report its *location* as a security finding.

**Deliverable:** `deploy/analysis/application-analysis.md` from `templates/application-analysis-report.md`. The Unknowns table becomes the agenda for Phase 2.

**Exit:** the user has seen the report. Ledger: `phase.completed` phase=1 with the report path.

## Phase 2 — Developer consultation and capacity planning

**Entry:** Phase 1 report exists.

**Work.** Run the groups in `consultation.md` (platform, load, SLA) one group per message, skipping anything Phase 1 settled. For every answer the developer cannot give, propose a numeric assumption with its rationale and mark it *Assumed, awaiting confirmation*. Then compute capacity with `capacity-planning.md`, listing inputs, formulas, results and the headroom applied. Flag any component whose size cannot be validated from metrics and recommend a load test with the specific numbers it should confirm.

**Deliverable:** `deploy/requirements/requirements-and-capacity.md` from `templates/requirements-capacity-report.md`.

**Exit (G1):** the developer confirms the assumptions table in writing. Record `approval.recorded` gate=G1 (name, verbatim text, artefact hash). Ledger: `phase.completed` phase=2.

## Phase 3 — Cloud selection and architecture recommendation

**Entry:** G1 recorded.

**Provider selection.** If the user named a provider, or the organisation already runs on one, do not re-open it. Otherwise ask: existing accounts and footprint, credits or enterprise agreements, team skills, data-residency and regulatory constraints, required managed services (a specific database engine, an AI model family), preferred regions. Recommend one provider with one paragraph of reasons. Multi-cloud only if explicitly requested, and then say what it costs in complexity.

**Adapter.** Read `providers/<provider>.md`. Perform capability validation for the target region(s) before designing (`provider-adapter-contract.md` §Capability validation). Any gap: explain, list the supported alternatives with their cost and architecture implications, and get the user's confirmation before changing the design.

**Options.** Build the shared model (`architecture-model.md`) from Phases 1–2. Present up to three options with `templates/architecture-options.md` (Cost-optimised, Balanced, High-availability); drop an option only when it would clearly violate a stated requirement, and say why it was dropped. Each option lists components, expected capacity, scalability, availability, security, operational complexity, indicative monthly cost (order of magnitude from the pricing service; the exact BOM comes in Phase 5), advantages, limitations, suitability.

**Recommendation.** Pick one. Explain why, how it satisfies each SLA number, why each service is needed, why the alternatives lost, the scaling path, operational responsibilities (who patches, who rotates, who is paged) and trade-offs.

**Feedback loop.** For every change the developer proposes, respond with a six-row impact table (cost, security, reliability, performance, scalability, maintainability) and a recommendation. Apply accepted changes to the model and re-validate it. Repeat until the user says the architecture is right.

**Deliverable:** `deploy/architecture/options.md` and `deploy/architecture/model.json` (validated by `scripts/validate-model.mjs`).

**Exit:** user agrees to proceed to environments and pricing. Ledger: `phase.completed` phase=3.

## Phase 4 — Environment selection

**Entry:** model exists.

**Work.** Ask which environments are required; offer DEV, QA, UAT, PROD and custom (for example `demo`, `perf`, `dr`). For each selected environment capture: account / subscription / project (existing or to be created by the organisation; the skill never creates billing containers), region, network isolation (own network, shared network with segregation, or shared with production — recommend against the last), compute sizing and autoscaling bounds, database sizing and HA, backup retention, monitoring depth, security policies (public access allowed?, IP allow-lists, MFA for console users), protection (deletion protection, change freeze windows). Recommend: non-production single-zone, minimum-sized, auto-stop where the provider supports it; UAT shaped like production but smaller; PROD as the SLA dictates.

**Deliverable:** `environments[]` in `model.json`.

**Exit:** user confirms the environment table. Ledger: `phase.completed` phase=4.

## Phase 5 — Pricing BOM

**Entry:** model with environments.

**Work.** For each environment, enumerate billable lines from the model (compute hours, storage GB-month, requests, data transfer, database instance + storage + backup + IOPS, cache, load balancer hours and LCUs/equivalents, DNS zone and queries, CDN, secrets, logs ingestion and retention, monitoring, backup vault, NAT, static IPs, certificates, support plan if requested). Derive quantities from the capacity plan with the formula on the line. Fetch unit prices with `scripts/price-<provider>.mjs`, saving each raw response under `deploy/bom/evidence/`. Follow `pricing-bom.md` for the coverage checklist and the unverified policy. Write `bom/<env>.bom.json` and render it with `scripts/render-bom.mjs`.

**Deliverable:** `bom/<env>.bom.json`, `bom/<env>.md`, evidence files, optional calculator link.

**Exit:** the user has seen the totals and the unverified lines. Ledger: `bom.generated` per environment with total and unverified count.

## Phase 6 — Architecture diagram and documentation

**Entry:** options chosen, BOM available.

**Work.** Write `architecture/architecture.md` from `templates/architecture-document.md`. Draw the deployment diagram (`documentation.md`): one logical diagram plus one per distinct environment shape, as editable `.drawio` with a PNG export. Keep identifiers that reveal account structure out of the document unless the user says the document is internal.

**Deliverable:** document + diagrams.

**Exit:** ledger `phase.completed` phase=6.

## Phase 7 — Architecture approval (G2)

Present together: the recommended option, the environment table, the BOM totals per environment (with the unverified count), the document link. Ask for one named approval that explicitly covers architecture, environments and BOM. Record with `templates/approval-record.md`; the record includes the SHA-256 of `model.json`, `architecture.md` and each `bom.json`. Ledger: `approval.recorded` gate=G2.

No template is generated before this event exists.

## Phase 8 — Prerequisite validation (G3)

**Entry:** G2 recorded; the user has given the account/subscription/project and a way to authenticate (never paste credentials into chat; use the CLI's own credential chain).

**Work (read-only, per environment):**

1. Identity: who am I, which account, which permissions (adapter gives the commands). State the permissions still missing for deployment.
2. Region and zones: the region exists, the needed zones are available, the required services are enabled/registered.
3. Quotas: compare the required counts (instances, vCPUs, IPs, load balancers, database instances) with the current limits; list those that need an increase.
4. Existing resources: inventory everything in scope (networks, subnets, DNS zones, certificates, registries, secret stores, databases, storage, load balancers, identities) by name and tag. Everything found is **protected**: it enters the design as an input (referenced by id or name in parameters), never as something the templates define.
5. Naming conflicts: every resource name the templates will create is checked for collision.
6. Organisational policies: guardrails (SCPs, Azure Policy, Org Policy) that would block the deployment.
7. Container images: the registry exists and the image for this release is present, or the build step is planned.
8. DNS and certificates: who controls the zone; is a certificate available or can one be issued.
9. Secrets: the secret names the application needs exist or will be created *by the owner* with real values; the templates only reference them.

**Deliverable:** `reports/<date>-prerequisites.md` with a findings table (OK / Needs action / Protected existing resource).

**Exit (G3):** the user acknowledges the findings and confirms the protected list and the actions taken. Ledger: `approval.recorded` gate=G3.

## Phase 9 — Native IaC generation

**Entry:** G3 recorded.

**Work.** Follow the adapter's template conventions. Layering, in dependency order: (1) foundation: network, subnets, routing, egress, security boundaries, identities, logging destinations; (2) data: databases, caches, object storage, queues, secret references, backup; (3) application: compute, load balancer, autoscaling, service discovery, configuration; (4) edge and observability: DNS, certificates, CDN, WAF, dashboards, alarms, budgets. One parameter set per environment holds only non-secret values and the ids of protected existing resources. Every stateful resource has retention on delete and deletion protection; every resource carries the standard tags/labels (`app`, `env`, `owner`, `managed-by=ax-skills-cloud-deployment`, `deployment-record=<id>`). Templates are hand-written native syntax, readable by a human, with comments explaining non-obvious choices.

**Deliverable:** `<provider>/templates/…`, `<provider>/parameters/<env>.*`.

**Exit:** ledger `templates.generated` with the file list and hashes.

## Phase 10 — Final review (G4, G5)

**Work.**

1. Validate and lint every template with the native tools the adapter names. Fix findings; show remaining warnings with reasons.
2. For each environment, produce the native change preview (change set, what-if, reconcile plan) without executing it. Save the raw output under `reports/`.
3. Write `reports/<date>-<env>-preview.md`: a table of every resource with action (Add / Modify / Replace / Remove), name, type, and reason. Any **Replace** or **Remove**, and any Modify of a protected existing resource (which should not occur; if it does, stop and redesign), is bolded and explained.
4. State the rollback path for this deployment in one paragraph.

**G4** (once): the user approves the implementation (templates + parameters), recorded with hashes.

**G5** (per environment): the user approves that environment's preview. For PROD and any environment the user has marked protected, the approval must contain the typed environment name and the phrase given in `approvals-and-audit.md`. A preview older than the templates it was made from is void: regenerate it.

## Phase 11 — Deployment

Execute exactly the approved preview (the adapter says how to execute a saved change set / what-if'ed deployment / reconcile plan). One environment at a time, DEV → QA → UAT → PROD unless the user decides otherwise, waiting for settle and reporting progress with real status output. Then write `<provider>/deployments/<env>.deployment.json` (`schemas/deployment-record.schema.json`): stack/deployment ids, template hashes, parameters file hash, approvals that authorised it, start/end times, outcome.

On failure: quote the native error, state whether the provider rolled back, list what exists now, propose the fix, and wait. Never re-run the deployment without telling the user what changed.

Ledger: `deployment.started`, `deployment.completed` (or `deployment.failed`).

## Phase 12 — Verification

Run the checklist in `deployment-and-lifecycle.md` §Verification. Each row shows the command, a short excerpt of its real output and a verdict (Pass / Fail / Not verified + why). Write `reports/<date>-<env>-verification.md`. Ledger: `verification.completed`.

## Phase 13 — Final report

`reports/<date>-final-report.md` from `templates/final-report.md`: what exists where, costs expected vs first observed, approvals, verification summary, open risks and follow-ups, operational handover (runbook pointers, alarms, on-call expectations, rotation schedule), rollback path, next review date. Ledger: `phase.completed` phase=13.

## Skipping and re-entering phases

- The user may skip an *analysis* phase by supplying its output (for example, their own capacity numbers). Record the supplied artefact and its provenance; do not skip the gate that follows it.
- The user may not skip G2, G4, G5 or G6. If they ask to "just deploy", explain in two sentences why the gates exist (cost visibility, change visibility, audit), then offer the fastest compliant path: a single combined review message where they approve G2, G4 and G5 for a non-production environment in one reply, each named explicitly.
- A change to `model.json` after G2 re-opens G2 for the affected parts. A change to templates after G4 re-opens G4 and voids previews.
