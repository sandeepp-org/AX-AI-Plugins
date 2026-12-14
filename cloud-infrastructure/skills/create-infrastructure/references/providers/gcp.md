# Google Cloud adapter

Native provisioning on Google Cloud needs an honest framing. **Deployment Manager** is deprecated and must not be assumed to exist. **Infrastructure Manager** is a Google service, but the artefact it runs is Terraform configuration, which principle 4 excludes. The remaining first-party, declarative mechanisms are:

1. **Config Connector (KRM)** — Google's Kubernetes Resource Model controllers, hosted on **Config Controller** (a managed instance, no cluster to run) or on an existing GKE cluster. Declarative YAML per resource, `kubectl diff` as the preview, `kubectl apply` as the deployment, native resource coverage for VPC, Cloud SQL, Cloud Run, Memorystore, Pub/Sub, Storage, IAM, Secret Manager, load balancing, monitoring. Best for production-grade estates; Config Controller is a BOM line.
2. **Native service manifests + idempotent gcloud reconciliation** — Cloud Run service/job YAML (`gcloud run services replace`), Cloud Deploy pipelines, Cloud Monitoring policy files, Cloud Armor policy files, plus `describe → compare → plan → apply` scripts for resources without a manifest form. Best for small deployments where a Config Controller instance would dominate the cost.

Choose in Phase 3 and record the decision; the document says which mechanism each layer uses. Management: `gcloud`, Google Cloud client libraries and REST APIs, `kubectl` for KRM, the Cloud Billing Catalog API for prices, and Google's MCP tooling when configured. Excluded: Terraform (including through Infrastructure Manager), Pulumi, Crossplane.

Contents: 1 Tooling · 2 Identity · 3 Regions · 4 Capabilities · 5 Service mapping · 6 Pricing · 7 Inspection · 8 Templates · 9 Validation · 10 Preview · 11 Provisioning · 12 Rollback · 13 Inventory · 14 Decommission · 15 Protection · 16 Gotchas

## 1. Native technology and tooling

- `gcloud version` ≥ 500; `gcloud auth login` / `gcloud auth application-default login` or a service account via Workload Identity; never ask for key files. `gcloud config set project <id>`; show project, account and region in every report.
- KRM path: `kubectl` ≥ 1.30 with the Config Controller kubeconfig (`gcloud anthos config controller get-credentials`); `kubectl explain <kind>` is the schema reference.
- Validation: `gcloud run services replace --dry-run`? not available; see §9 for what validates what.

## 2. Account and identity validation (read-only)

```
gcloud auth list ; gcloud config list
gcloud projects describe <project-id>                                  # number, parent (org/folder), lifecycle state
gcloud projects get-iam-policy <project-id> --flatten="bindings[].members" --filter="bindings.members:<account>" --format="table(bindings.role)"
gcloud services list --enabled --project <project-id>
gcloud billing projects describe <project-id>                          # billing account linked?
gcloud resource-manager org-policies list --project <project-id>       # constraints in force
```
Deployment typically needs `roles/run.admin`, `roles/cloudsql.admin`, `roles/compute.networkAdmin`, `roles/secretmanager.admin`, `roles/iam.serviceAccountAdmin`, `roles/iam.serviceAccountUser`, `roles/monitoring.editor`, `roles/dns.admin`, `roles/storage.admin`, `roles/serviceusage.serviceUsageAdmin`; with KRM, the Config Controller service account needs them instead. Report the missing roles by name.

## 3. Region and zone discovery

```
gcloud compute regions list ; gcloud compute zones list --filter="region:<region>"
gcloud run regions list
gcloud compute machine-types list --zones <zone-a>,<zone-b> --filter="name~e2-"
gcloud sql tiers list ; gcloud sql flags list --database-version POSTGRES_16
gcloud compute regions describe <region> --format="yaml(quotas)"       # CPUs, addresses, networks …
gcloud redis regions describe <region>                                 # Memorystore availability
```

## 4. Capability validation

| Requirement | Check |
|---|---|
| Cloud SQL engine/version, regional HA, PITR | `gcloud sql tiers list`; `--availability-type REGIONAL` support is universal in regions with ≥ 2 zones; PITR needs binary/WAL logging on |
| Cloud Run in region, CPU/memory limits, min instances | `gcloud run regions list`; limits in docs (8 vCPU / 32 GiB gen2) |
| Memorystore tier (Basic/Standard), Redis version | `gcloud redis regions describe <region>` |
| Global external ALB + serverless NEG, Cloud Armor, managed certs | global services; confirm Premium network tier not blocked by org policy (`constraints/compute.restrictNonPremiumNetworkTier`) |
| Private IP for Cloud SQL (private services access or PSC) | `gcloud services vpc-peerings list --network <vpc>` or PSC support in region |
| Public ingress allowed | org policy `constraints/iam.allowedPolicyMemberDomains` may forbid `allUsers` on Cloud Run; then ingress must go through the LB with IAP or the invoker role on the LB's identity |
| Config Controller available | `gcloud anthos config controller list` and region list in docs |
| Log retention | Cloud Logging buckets 1–3650 days; set explicitly |

Gap protocol: `provider-adapter-contract.md`. Substitutes: a nearby region; AlloyDB when a PostgreSQL feature is missing from Cloud SQL; GKE Autopilot when Cloud Run cannot run the workload (privileged, long-lived TCP).

## 5. Service mapping

| Model requirement | Default native service | Choose instead when |
|---|---|---|
| `http-service` container | Cloud Run service (gen2, min instances ≥ 1 in prod, Direct VPC egress) behind a global external Application Load Balancer with a serverless NEG | GKE Autopilot for workloads Cloud Run cannot host; Cloud Functions (2nd gen) for function-shaped code |
| `static-site` | Cloud Storage bucket + Cloud CDN behind the same global LB | Firebase Hosting for SPA-only sites with Git-based deploys |
| `worker` | Cloud Run service with CPU always allocated and min instances 1, scaled on Pub/Sub push or queue depth | Cloud Run Job for batch |
| `scheduled-job` | Cloud Scheduler → Cloud Run Job (`gcloud scheduler jobs create http` to the run.googleapis.com job run endpoint) | – |
| `realtime-gateway` | Cloud Run with session affinity + Memorystore pub/sub | GKE when connections exceed Cloud Run's concurrency/timeout model |
| `relational` PostgreSQL/MySQL | Cloud SQL (Enterprise edition; `REGIONAL` availability in prod; private IP) | AlloyDB for high throughput or Postgres extensions Cloud SQL lacks |
| `key-value-cache` | Memorystore for Redis (Basic in non-prod, Standard HA in prod) | Memorystore for Redis Cluster at scale |
| `object-storage` | Cloud Storage (uniform bucket-level access, public access prevention, versioning, lifecycle) | – |
| `message-queue` | Pub/Sub (with dead-letter topic) ; Cloud Tasks for rate-limited work | – |
| `search` | PostgreSQL full-text or Vertex AI Search | – |
| `secret-store` | Secret Manager (automatic replication or user-managed in-region for residency) | – |
| Ingress TLS, WAF, CDN, DNS | Global external ALB + Google-managed certificate (Certificate Manager) + Cloud Armor policy + Cloud CDN; Cloud DNS | Regional external ALB when residency forbids global anycast |
| Egress | Cloud NAT on the VPC; Direct VPC egress from Cloud Run; Private Google Access on subnets | – |
| Identity | one service account per component; Workload Identity on GKE; IAM conditions where useful | – |
| Observability | Cloud Logging (structured JSON), Cloud Monitoring dashboards and alerting policies, notification channels; Cloud Trace optional | – |
| Budget | Cloud Billing budget scoped to the project with 50/80/100 % alerts | – |
| Backup | Cloud SQL automated backups (7–365) + PITR; bucket versioning or turbo replication | – |

**Sizing translation.** Cloud Run: CPU 1, 2, 4, 8 (fractional < 1 in gen1 only), memory 128 MiB–32 GiB, concurrency default 80 (set to match the capacity plan: `k × vCPU`), min/max instances from the plan. Cloud SQL: `db-custom-<vcpu>-<memoryMiB>` (prod 2 vCPU / 7.5 GiB as a floor), `db-f1-micro`/`db-g1-small` for non-prod only; REGIONAL doubles the instance cost. Memorystore Basic 1 GiB non-prod; Standard 1–5 GiB prod.

## 6. Pricing integration

Cloud Billing Catalog API through `scripts/price-gcp.mjs` (token from `gcloud auth print-access-token`, or `GOOGLE_API_KEY`):

```
node <skill>/scripts/price-gcp.mjs --list-services --out deploy/bom/evidence/gcp-services.json
node .../price-gcp.mjs --service "Cloud Run" --region asia-southeast1 --sku-filter "CPU Allocation Time" --out deploy/bom/evidence/run-cpu.json
node .../price-gcp.mjs --service "Cloud SQL" --region asia-southeast1 --sku-filter "Regional - vCPU" --sku-filter PostgreSQL --out deploy/bom/evidence/sql-vcpu.json
node .../price-gcp.mjs --service "Compute Engine" --region asia-southeast1 --sku-filter "Cloud NAT" --out deploy/bom/evidence/nat.json
```
`--service` accepts a display name (resolved through the services list) or a service id. Record `skuId`, `description`, `category.usageType`, `pricingExpression.usageUnit`, the tiered rates (`units` + `nanos` → decimal) and `serviceRegions`. Pitfalls: SKUs are regional lists, so filter by `serviceRegions` containing the region or `global`; Cloud Run bills CPU per vCPU-second and memory per GiB-second with a free tier the baseline excludes; Cloud SQL splits vCPU, RAM, storage, backup and HA into separate SKUs; network egress tiers depend on destination; `nanos` must be divided by 1e9.

Shareable estimate: Google Cloud Pricing Calculator saved link in `bom.json`.

## 7. Infrastructure inspection (read-only)

```
gcloud asset search-all-resources --scope projects/<project-id> --query "labels.managed-by=ax-skills-cloud-deployment" --format="table(assetType,name,location)"
gcloud compute networks list ; gcloud compute networks subnets list ; gcloud compute routers list ; gcloud compute addresses list
gcloud dns managed-zones list ; gcloud certificate-manager certificates list
gcloud artifacts repositories list ; gcloud artifacts docker images list <region>-docker.pkg.dev/<project>/<repo>
gcloud sql instances list ; gcloud redis instances list --region <r> ; gcloud storage buckets list ; gcloud secrets list
gcloud run services list ; gcloud run jobs list ; gcloud compute backend-services list ; gcloud compute security-policies list
gcloud iam service-accounts list
gcloud resource-manager org-policies list --project <project-id>
```
Naming conflicts: `gcloud sql instances describe <name>` (note: a deleted Cloud SQL instance name is reserved for about a week), `gcloud storage buckets describe gs://<name>` (global namespace), `gcloud run services describe <name> --region <r>`, `gcloud secrets describe <name>`.

Everything found is protected; its names/self-links go into the environment parameter file and are referenced, never declared.

## 8. Template conventions

```
deploy/gcp/
├── mechanism.md                      which mechanism (KRM or manifests+reconcile) per layer, and why
├── krm/                              when Config Connector is chosen
│   ├── 00-foundation/*.yaml          ComputeNetwork, ComputeSubnetwork, ComputeRouter(+NAT), IAMServiceAccount, IAMPolicyMember, LoggingLogBucket
│   ├── 10-data/*.yaml                SQLInstance (+ SQLDatabase, SQLUser via Secret), RedisInstance, StorageBucket, PubSubTopic/Subscription, SecretManagerSecret (shells)
│   ├── 20-application/*.yaml         RunService, RunJob, CloudSchedulerJob
│   ├── 30-edge-observability/*.yaml  ComputeBackendService, ComputeURLMap, ComputeTargetHTTPSProxy, ComputeGlobalForwardingRule, ComputeSecurityPolicy, CertificateManager*, DNSRecordSet, MonitoringAlertPolicy, MonitoringNotificationChannel, BillingBudgetsBudget
│   └── kustomization.yaml per env     deploy/gcp/krm/overlays/<env>/ patches sizes, labels, project
├── manifests/<env>/                  when the manifest+reconcile mechanism is chosen
│   ├── 00-foundation/resources.yaml + plan.sh + apply.sh
│   ├── 10-data/resources.yaml + plan.sh + apply.sh
│   ├── 20-application/<component>.service.yaml  (Cloud Run v1 Service manifest)
│   └── 30-edge-observability/{alert-policies/*.json, armor-policy.yaml, plan.sh, apply.sh}
├── parameters/<env>.env              non-secret values and names of protected resources, sourced by the scripts / used by kustomize
└── deployments/<env>.deployment.json
```
- Names `<slug>-<env>-<component>`; labels on everything: `app`, `env`, `owner`, `managed-by`, `deployment-record` (Cloud Run labels in metadata; bucket labels; Cloud SQL `settings.userLabels`).
- Secrets: Secret Manager secret *shells* are created by the templates; values are added by the owner (`gcloud secrets versions add <name> --data-file=-`); Cloud Run mounts them as env vars via `valueFrom.secretKeyRef` / `run.googleapis.com/secrets`. Cloud SQL users: use IAM database authentication where the application supports it; otherwise the password is a Secret Manager secret created with a generated value by the apply script and never printed.
- `plan.sh` must only print; `apply.sh` must be idempotent (`describe` first, `create` if absent, `update` with explicit flags if drifted, `replace` for Cloud Run manifests). Every script sources `parameters/<env>.env` and refuses to run if `GOOGLE_CLOUD_PROJECT` does not match the parameter file.
- Protection: Cloud SQL `--deletion-protection`; bucket `retentionPolicy` where legally needed; KRM `cnrm.cloud.google.com/deletion-policy: abandon` on every stateful resource so deleting the KRM object never deletes the cloud resource; project lien on prod (`gcloud alpha resource-manager liens create`).

## 9. Validation and lint

- KRM: `kubectl apply --dry-run=server -k deploy/gcp/krm/overlays/<env>` (schema and admission validation without creating anything); `kustomize build` to inspect the rendered YAML.
- Cloud Run manifests: `gcloud run services replace <file> --dry-run` is **not** available; validate shape with `kubectl apply --dry-run=client -f` against the Knative Service schema or by reviewing against `gcloud run services describe --format=export` of a known-good service. Say in the report that Cloud Run manifests are validated by review, not by a server-side check.
- Monitoring policies: `gcloud monitoring policies create --policy-from-file` has no dry run; validate JSON with `node -e` parse and review.
- Scripts: `bash -n plan.sh apply.sh`; `shellcheck` when installed.

## 10. Change preview

- KRM: `kubectl diff -k deploy/gcp/krm/overlays/<env> > deploy/reports/<date>-<env>.krm-diff.txt` (exit code 1 means differences; 0 means empty preview). Creates show whole objects; modifies show field diffs; a removed object is a **Remove** (with `abandon`, the cloud resource stays).
- Manifests: `plan.sh` prints one line per resource: `CREATE|UPDATE|NO-OP|REPLACE <type> <name> <fields>` by diffing `describe --format=json` against the manifest/parameters; for Cloud Run, `gcloud run services describe --format=export` diffed against the manifest. Save output to `deploy/reports/<date>-<env>.plan.txt`.
- State explicitly in the preview report which resource kinds have no server-side preview on this path (for example `gcloud monitoring policies`), and describe the expected change from the file diff.

## 11. Provisioning and status

- KRM: `kubectl apply -k deploy/gcp/krm/overlays/<env>`; `kubectl get <kind> <name> -o jsonpath='{.status.conditions}'` until `Ready=True`; `kubectl describe` shows the controller's error on `UpdateFailed`. Config Controller reconciles continuously, so out-of-band changes are reverted; say so in the document.
- Manifests: `apply.sh` per layer, in order; it prints each gcloud command before running it and stops at the first failure. Wait with `gcloud sql operations wait`, `gcloud run services describe --format="value(status.conditions)"`, `gcloud compute operations wait`.
- Enabling APIs (`gcloud services enable …`) is part of the foundation layer and takes 1–2 minutes.
Expected durations: foundation 3–8 min (NAT, private services access peering ~3 min); data 10–20 min (Cloud SQL REGIONAL ~10–15); application 2–5 min; edge 10–60 min (managed certificate provisioning after DNS points at the LB).

## 12. Rollback and recovery

- Cloud Run: revisions are immutable; `gcloud run services update-traffic <svc> --to-revisions <prev>=100` rolls back instantly.
- KRM: revert the manifest in git, `kubectl diff`, G6, `kubectl apply`.
- Manifests: re-run `apply.sh` with the previous parameter/manifest versions after a `plan.sh` preview and G6.
- Cloud SQL: `gcloud sql backups create` before risky changes; restore (`gcloud sql backups restore` or PITR with `gcloud sql instances clone --point-in-time`) produces a new instance; switch the connection secret, never delete the old instance in the same step.
- Drift: `kubectl diff` or `plan.sh` shows it; report before updating.

## 13. Resource inventory

```
gcloud asset search-all-resources --scope projects/<project-id> --query "labels.deployment-record=<id>" --format="table(assetType,name,location,state)"
kubectl get all,sqlinstances,runservices,storagebuckets -l deployment-record=<id> -n <ns>     # KRM path
```

## 14. Decommissioning

Reverse order: edge (LB chain, DNS, certs, policies), application (Cloud Run, scheduler), data (with `abandon`/retention honoured), foundation (NAT, subnets, VPC; the peering for private services access last). Before data: `gcloud sql backups create`, `gcloud sql export sql` to a retained bucket when the approval asks for an export, bucket versioning confirmed. Deletion protection on Cloud SQL and liens are removed only after the typed approval. Afterwards `search-all-resources` by record id lists what remains; orphans are asked about. Cloud SQL instance names stay reserved briefly; say so.

## 15. Existing-resource protection mechanisms

Cloud SQL deletion protection, bucket retention policies and public access prevention, project liens, IAM Deny policies, org policy constraints, KRM `abandon` deletion policy, referencing existing resources by name in parameters instead of declaring them. Acquiring an existing resource under KRM (`cnrm.cloud.google.com/management-conflict-prevention-policy`, acquisition by matching name) is a separate operation with its own approval.

## 16. Known limits and gotchas

- The default Cloud Run service account is the Compute Engine default SA with broad roles; always set a dedicated `serviceAccountName`.
- Private IP for Cloud SQL needs an allocated range and a `servicenetworking` peering (or PSC); the peering is a foundation-layer resource and the slowest to delete.
- `gcloud run services replace` replaces the whole spec; anything set out of band (traffic splits, env vars) is lost unless in the manifest.
- Org policy `iam.allowedPolicyMemberDomains` blocks `allUsers` invoker bindings; public services then need the LB path with the invoker role for the LB's service agent or IAP.
- A serverless NEG LB needs Premium network tier and a global static IP; Cloud Armor attaches only to a backend service.
- Memorystore is reachable only from the VPC: Cloud Run needs Direct VPC egress (recommended) or a Serverless VPC Access connector (an extra BOM line).
- Config Controller is billed hourly and is the largest fixed cost of the KRM path; price it in every environment that uses it (or share one controller across projects and say so).
- Cloud SQL instance names are reserved for about a week after deletion; Cloud Storage bucket names are global.
- Billing Catalog `nanos` are 1e-9 units; a `units: "0", nanos: 24000000` rate is $0.024.
- Enabling an API or creating a service account is a change in the project even though it is harmless; it still appears in the preview and is covered by G5.
