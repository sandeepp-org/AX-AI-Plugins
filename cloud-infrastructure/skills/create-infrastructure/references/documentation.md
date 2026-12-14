# Architecture document and diagrams

The document is what the approver signs and what the next engineer reads. It must be understandable without this skill or the chat history, and every number in it must come from `model.json`, the capacity report or the BOM.

## `deploy/architecture/architecture.md`

Use `templates/architecture-document.md`. Section contract:

1. **Summary** — what is being deployed, where, for whom, at what monthly cost per environment, and the SLA it is designed for. Ten lines.
2. **Application overview** — components and data stores from Phase 1, one table, with the hosting consequence per row.
3. **Requirements** — platform, load, SLA; the confirmed assumptions with their G1 reference.
4. **Capacity plan** — inputs, formulas, results, sensitive lines, load-test recommendation.
5. **Options considered** — the three options in one comparison table and the reason the recommendation won.
6. **Target architecture** — the logical diagram, then a narrative per layer (edge, application, data, security, observability), each paragraph naming the requirement it satisfies.
7. **Service mapping** — requirement → native service → size/class → reason, one row per component and data store (the adapter fills this).
8. **Environments** — the Phase 4 table; a diagram per environment shape when they differ.
9. **Security** — identity model, network boundaries, encryption, secrets handling, logging and audit, compliance controls, what is deliberately not done and why.
10. **Availability and recovery** — zones, failover behaviour, RTO/RPO achieved vs required, backup schedule, DR drill cadence, rollback approach.
11. **Operations** — deployment procedure summary, monitoring and alarms, on-call expectations, patching responsibilities (provider vs team), rotation schedule, cost monitoring and budgets.
12. **Costs** — BOM totals per environment, top lines, unverified count, optional commitments, accuracy statement.
13. **Risks and open items** — each with owner and mitigation.
14. **Approvals** — table filled from `deploy/approvals/` as gates are passed.
15. **Appendix** — model version and hash, pricing retrieval dates, glossary.

Write for the organisation's decision-maker in sections 1, 5, 12 and 13; for engineers elsewhere. No chat transcript fragments. No account identifiers unless the user says the document is internal.

## Diagrams

Editable source is mandatory: `deploy/architecture/diagrams/<name>.drawio` with a `<name>.png` export beside it. Use the `drawio-skill` when it is available (it generates the XML and exports locally); otherwise write the draw.io XML directly and tell the user the PNG export needs the draw.io desktop CLI.

Diagrams to produce:

- `logical-architecture` — provider-neutral boxes: users → edge → application components → data stores → external integrations; observability and security as side bands.
- `deployment-<env-shape>` — one per distinct shape (usually `prod` and `non-prod`): region, zones, networks and subnets as containers; the native services inside them with their size/class as a label; arrows for request flow (solid) and replication/backup (dashed). Use the provider's official icon set if the tool offers it; else plain shapes with the native service name.
- `request-flow` (optional) — a sequence for the main request path when the edge layer is non-trivial (CDN + WAF + load balancer + auth).

Conventions: left-to-right flow; the environment, region and zone names in the container labels; no identifiers that reveal account structure; a legend; the model version in the footer so stale diagrams are recognisable.

## Keeping them current

A change to `model.json` after the document was written requires updating sections 6–8 and 12 and the affected diagram, bumping the model version in the footer, and re-opening G2 for the changed parts. Record the update as `document.updated` in the ledger.
