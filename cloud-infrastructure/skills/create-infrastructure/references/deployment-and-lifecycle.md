# Deployment and lifecycle

Contents: Preflight · Preview · Execution · Verification · Updates · Rollback · Recovery · Decommissioning · Idempotency and ownership · Existing-resource protection

## Preflight (Phase 8 detail and the check before every execution)

Immediately before executing any change, re-run the fast checks even if Phase 8 passed days ago: identity is the expected account; region matches the parameters; the templates' hashes match the approved ones; the preview is newer than the templates; no change freeze is active for the environment; quotas still have room. A mismatch stops the deployment with an explanation.

## Preview

The native preview is the contract between the approver and the executor: the executor runs *that* preview, not a fresh one. Save the raw preview output beside the report. The report lists every resource with Action, Logical name, Native type, Physical id (if existing), Reason. Highlight: **Replace** (resource recreated: downtime or data loss risk), **Remove**, any action on a resource not created by this deployment record (should never appear; stop if it does), and property changes on data stores.

If the provider's preview cannot express part of the change (some services have no preview), say so explicitly and describe the expected effect from the template diff.

## Execution

- One environment at a time; DEV → QA → UAT → PROD by default.
- Execute the approved preview artefact (the adapter names the command). Poll status with real commands; report milestones (started, N of M resources complete, settled) with the native status text.
- Timebox: if the deployment exceeds the adapter's expected duration by 2×, report and ask rather than wait silently.
- Failure: quote the native error for the failing resource; state whether the provider rolled back automatically and what state the stack/deployment is in; list resources that exist; propose the fix; do not retry without the user's word. A failed first deployment that the provider left in a failed state may need to be deleted before retry: that deletion is itself a change and needs the user's yes.
- Write `<provider>/deployments/<env>.deployment.json` (`schemas/deployment-record.schema.json`) on completion and on failure.

## Verification

Each item: command, output excerpt, verdict. Verdicts are Pass, Fail, or Not verified (with the reason: no access, no endpoint, not applicable).

1. Deployment status is the provider's success state for every layer.
2. Inventory: list resources tagged with the deployment record id; compare with the template's expected set; report extras and missing.
3. Health: HTTP health/readiness endpoints return the expected status through the public entry point and, where possible, directly inside the network.
4. TLS: certificate valid for the domains, protocol ≥ TLS 1.2, HTTP redirects to HTTPS.
5. DNS: records resolve to the deployed entry point.
6. Data: database reachable from the application (via a health endpoint that touches it, or a one-off task), not reachable from the internet (connection attempt from outside times out or is refused).
7. Security posture: no data store or compute has public ingress except the load balancer/CDN; storage buckets block public access; encryption at rest on; audit/flow logs enabled; identities have no wildcard admin; secrets are referenced from the secret store (check a running instance's environment variable *names*, never values).
8. Autoscaling and alarms exist with the configured thresholds; budget alert exists for the environment.
9. Backups: first automated backup scheduled or taken; point-in-time recovery on where required.
10. Observability: application logs arrive in the log destination; a dashboard exists.
11. Smoke test: the application's own smoke/e2e path if the user has one, or a sign-in + one read request.
12. Cost: the environment's tags make its cost visible; the first cost explorer/billing figure, when available, is compared with the BOM.

## Updates

Change the model (or just the templates for pure infrastructure changes), bump the version, re-validate, regenerate templates, and re-enter Phase 10: validate, preview, G4 (if templates changed) and G5 for each environment. Data-affecting changes (engine version, storage class, instance class of a database) carry an explicit note on downtime and a pre-change snapshot step in the preview report. Application-only releases (new image tag) are still previewed; the preview is small and the approval is quick, which is the point.

## Rollback

State the rollback path before every deployment. Typical paths:

- Provider automatic rollback of a failed create/update (AWS stack rollback; Azure leaves the previous resources in place for incremental deployments; GCP reconcile stops and the manifest version is reverted).
- Re-deploy the previous approved template/parameter version (its hashes are in the previous deployment record) through a new preview and G6.
- Application rollback: previous image tag through the same path.
- Data: a database rollback is a restore, which is data loss for anything written since; take a snapshot before risky changes and say in the plan that the restore creates a new instance that must be switched to.

Never roll back by deleting and recreating a data store.

## Recovery

For an outage or data loss: establish the facts with real commands (status, events, recent changes from the ledger), present them, propose the smallest action that restores service, get G6, execute, verify, and record a `note` with the timeline. Restores go to a new instance; cut over only after verification.

## Decommissioning

1. Confirm scope: environment, resources (from the deployment record), and the data decision (retain or delete after final backup).
2. Export an inventory and the final configuration to `reports/`.
3. Take final backups of every data store and verify they exist.
4. Typed approval (`DECOMMISSION <ENV-NAME>` + data statement). Production additionally requires the approver to restate the retention decision in their own words.
5. Delete in reverse layer order through the native mechanism, with retained data stores left in place (retention policies ensure this even if the delete is clumsy).
6. Verify nothing tagged with the record id remains except the retained stores; list orphans (manually created resources in the same network) and ask before touching them.
7. Record `decommission.executed`; keep the deployment record with `status: decommissioned`.

## Idempotency and ownership

Ownership is derived from two things and nothing else: the native stack/deployment identity in `<provider>/deployments/<env>.deployment.json`, and the `managed-by` + `deployment-record` tags/labels the templates put on every resource. No separate manifest is kept; re-running a deployment with unchanged templates and parameters must produce an empty preview. Deterministic names (`<slug>-<env>-<component>`) make duplicates impossible and collisions detectable in Phase 8.

## Existing-resource protection

Anything found in Phase 8 that the skill did not create is protected. Protection means: it is never declared in a template (no import, no adoption), its id is passed in through parameters when the design depends on it, the preview is checked for any action touching it, and template-level safeguards (stack policies, deny settings, deletion protection) are set where the provider supports them. Taking over an existing resource is a lifecycle operation of its own, with its own written approval naming the resource, and the adapter's import/adopt procedure; it is never done as a side effect of a deployment.
