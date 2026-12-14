# Shared architecture model

`deploy/architecture/model.json` is the single provider-independent description of what must be deployed. The core writes it from Phases 1–4; the adapter reads it to choose native services, price the BOM and generate templates. The schema is `schemas/architecture-model.schema.json`; validate after every change:

```
node <skill>/scripts/validate-model.mjs deploy/architecture/model.json
```

The model names *requirements*, never cloud services. "relational database, PostgreSQL 16, 50 GB, synchronous standby in a second zone, 14-day backups, point-in-time recovery" is a requirement; "RDS Multi-AZ db.t4g.medium" is the AWS adapter's answer to it and lives in the adapter's mapping table inside `architecture.md`, not in the model.

## Top-level shape

| Field | Purpose |
|---|---|
| `application` | name, slug (lowercase, hyphens, ≤ 20 chars; used in every resource name), description, repository, owner |
| `provider` | `{ "name": "aws" | "azure" | "gcp" | <other>, "regions": { "primary": "...", "secondary"?: "..." } }`, chosen in Phase 3 |
| `components[]` | each deployable unit |
| `dataStores[]` | every stateful service |
| `network` | exposure and isolation requirements |
| `security` | identity, secrets, encryption, logging, compliance |
| `availability` | SLA target, zone/region redundancy, RTO, RPO |
| `scaling` | default autoscaling policy (components may override) |
| `observability` | logs, metrics, tracing, alerting targets |
| `backupAndRecovery` | retention, frequency, DR strategy |
| `capacity` | the confirmed numbers from Phase 2 (inputs and derived) |
| `environments[]` | Phase 4 table; per-environment overrides |
| `costConstraints` | budget per environment and currency |
| `provenance` | confidence per section, approvals that cover the current version, model version |

## Components

A component is one process type with its own scaling behaviour.

```json
{
  "name": "api",
  "kind": "http-service",              // http-service | static-site | worker | scheduled-job | realtime-gateway | mobile-backend-api | function
  "runtime": { "language": "node", "version": "22", "image": "built-from-Dockerfile", "dockerfile": "back-end/app/Dockerfile" },
  "port": 3000,
  "healthCheck": { "path": "/health", "intervalSeconds": 30, "timeoutSeconds": 5, "healthyThreshold": 2, "unhealthyThreshold": 3 },
  "readinessCheck": { "path": "/ready" },
  "exposure": "public-via-load-balancer",   // public-via-load-balancer | public-via-cdn | internal | none
  "stateless": true,
  "resources": { "vcpu": 1, "memoryMiB": 2048 },
  "scaling": { "min": 2, "max": 6, "metric": "cpu", "target": 60 },
  "configuration": ["APP_ENV", "LOG_LEVEL"],      // non-secret variable names the platform must supply
  "secrets": ["jwt-secret", "postgres-url"],       // secret NAMES the platform must inject from the secret store
  "dependsOn": ["dataStores.primary-db", "dataStores.session-cache"],
  "egress": ["email-provider-api", "ai-model-api"],  // named external destinations for firewall/NAT reasoning
  "schedule": null                                   // cron expression for scheduled-job kinds
}
```

Static sites (`static-site`) carry `buildOutputDir` and `spaFallback`; real-time gateways carry `stickySessions` and `fanOut: "pubsub-required"`; functions carry `trigger`.

## Data stores

```json
{
  "name": "primary-db",
  "kind": "relational",               // relational | document | key-value-cache | object-storage | message-queue | search | time-series | secret-store
  "engine": "postgresql",
  "engineVersion": "16",
  "extensions": ["pgcrypto"],
  "sizing": { "storageGiB": 50, "iops": "baseline", "connections": 40, "memoryHint": "working set 4 GiB" },
  "highAvailability": "synchronous-standby-second-zone",   // none | synchronous-standby-second-zone | multi-region
  "readReplicas": 0,
  "backup": { "retentionDays": 14, "pointInTimeRecovery": true, "crossRegionCopy": false },
  "encryption": { "atRest": "provider-managed-key", "inTransit": "required" },   // or customer-managed-key
  "access": "private-only",
  "deletionProtection": true,
  "retainOnDelete": true
}
```

Object storage adds `versioning`, `lifecycle` (transition/expiry days), `publicRead: false`, `cdn: true|false`; queues add `visibilityTimeoutSeconds`, `deadLetter: true`; caches add `evictionPolicy`, `clustered`.

## Network

```json
{
  "exposure": "public",                     // public | private | hybrid
  "ingress": { "tls": "required", "minimumTlsVersion": "1.2", "domains": ["app.example.org", "api.example.org"], "waf": "managed-rules", "ipAllowList": [] },
  "isolation": "dedicated-network-per-environment",   // dedicated-network-per-environment | shared-network-segregated | shared-with-production (discouraged)
  "privateDataPlane": true,                 // data stores reachable only from the application subnets
  "egress": "nat-with-allowlist-later",     // nat | nat-with-allowlist-later | private-endpoints-only
  "privateEndpointsForProviderServices": ["object-storage", "secret-store"],
  "existing": []                            // protected resources discovered in Phase 8, by name/id, with their role
}
```

## Security, availability, scaling, observability, backup

```json
"security": {
  "identityModel": "one-identity-per-component-least-privilege",
  "secretStore": "provider-managed",
  "secretRotation": "owner-managed",
  "encryptionAtRest": "all-stores",
  "auditLogging": "control-plane-and-data-access",
  "vulnerabilityScanning": "container-images",
  "compliance": ["personal-data"],
  "consoleAccess": "mfa-required"
},
"availability": { "slaTarget": 99.9, "zones": 2, "regions": 1, "rtoMinutes": 60, "rpoMinutes": 15 },
"scaling": { "policy": "target-tracking", "cooldownSeconds": 120 },
"observability": {
  "logs": { "format": "json", "retentionDaysHot": 90, "archive": true },
  "metrics": { "custom": true },
  "tracing": "optional",
  "alerting": { "channels": ["email", "chat-webhook"], "alarms": ["5xx-rate", "p95-latency", "cpu", "db-connections", "db-storage", "queue-depth", "budget"] },
  "dashboards": true
},
"backupAndRecovery": { "strategy": "multi-zone-same-region", "drillCadence": "quarterly" }
```

## Capacity

Record the confirmed inputs and derived numbers from `capacity-planning.md` so the BOM and the templates use the same figures:

```json
"capacity": {
  "inputs": { "dailyActiveUsers": 5000, "peakConcurrentUsers": 600, "requestsPerUserPerMinute": 4, "peakMultiplier": 2, "rpsPerVcpu": 100, "targetUtilisation": 0.6 },
  "derived": { "peakRps": 80, "vcpuNeeded": 1.33, "dbQps": 400, "dbConnectionsPeak": 40, "dbStorageGiBYear1": 38, "logGiBPerMonth": 33, "egressGiBPerMonth": 120 },
  "loadTestRecommended": true,
  "loadTestMustConfirm": ["≥100 rps/vCPU at p95 < 300 ms", "≤40 db connections at 80 rps"]
}
```

## Environments

```json
{
  "name": "prod",
  "kind": "prod",                      // dev | qa | uat | prod | custom
  "account": { "kind": "aws-account", "id": "<set in parameters>", "existing": true },
  "region": "ap-southeast-1",
  "isolation": "dedicated-network-per-environment",
  "overrides": { "components": { "api": { "scaling": { "min": 2, "max": 6 } } }, "dataStores": { "primary-db": { "highAvailability": "synchronous-standby-second-zone" } } },
  "protection": { "deletionProtection": true, "typedApprovalRequired": true, "changeFreeze": [] },
  "autoStop": false,
  "monitoringDepth": "full",
  "budgetMonthly": { "amount": 900, "currency": "USD" }
}
```
Non-production defaults: `highAvailability: none`, `scaling.min: 1`, `autoStop: true` where supported, `typedApprovalRequired: false`, `monitoringDepth: "basic"`.

## Provenance

```json
"provenance": {
  "modelVersion": 3,
  "confidence": { "components": "verified", "dataStores": "verified", "capacity": "assumed-confirmed-G1", "network": "designed" },
  "approvals": ["02-G2-architecture"],
  "lastValidated": "2026-11-09T10:12:00Z"
}
```
Bump `modelVersion` on every change; G2 records the hash of the version it approved.

## What the adapter does with it

For each component and data store the adapter writes a mapping row (requirement → native service → size/class → why) into `architecture.md` §Service mapping, prices it in the BOM, and generates it in the templates. The mapping is the adapter's; the model stays neutral so a second provider can be evaluated from the same file.
