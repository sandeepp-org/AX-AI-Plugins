# Capacity planning

Sizing is arithmetic the developer can check, not a feeling. Show inputs, formula, result and headroom for every line. Keep the model simple enough to recompute by hand; precision beyond one significant figure is false.

## Inputs (from consultation)

| Symbol | Meaning | Typical source |
|---|---|---|
| U_dau | daily active users | developer |
| C_peak | peak concurrent users | developer, or U_dau × 0.1–0.2 |
| r | requests per active user per minute | developer, or 2–6 for forms/APIs, 10–20 with polling |
| M | peak multiplier over the measured or estimated peak | 1.5–3 (business), up to 10 (campaign) |
| S_req, S_resp | average request / response payload bytes | code or logs |
| q | database queries per request | code (ORM patterns), or 3–8 |
| w | write ratio of queries | code, or 0.2 |
| k | requests per second one vCPU can serve at target p95 | load test; without one use the runtime's conservative figure below |
| ρ | target CPU utilisation at peak | 0.6 (leaves burst headroom) |
| N+1 | redundancy: one more instance than capacity needs | always for ≥99.9 % |
| F_day, S_file, R_days | files uploaded per day, average size, retention days | developer |
| G_month | database growth per month (GB) | developer or rows × row size |
| L_bytes | log bytes per request | code; JSON logs ~600–1,500 B |
| H | planning horizon (months) | 12–24 |

Conservative `k` without a load test (requests per second per vCPU at p95 < 300 ms, CRUD API with a database): Node/Go/.NET 150–300 → use 100; Python/Ruby sync 30–60 → use 25; JVM 200–400 → use 120; SSR front-end 20–60 → use 20. Say that these are conservative placeholders and that a load test replaces them.

## Formulas

**Peak request rate**

```
RPS_peak = C_peak × r / 60 × M
```
Connected users are not requesting users: `C_peak` is people active in the busiest minute, and `r` is how often each actually calls the server. A websocket connection costs memory and a file descriptor, not requests; size real-time separately (below).

**Compute**

```
vCPU_needed  = RPS_peak / (k × ρ)
instances    = ceil(vCPU_needed / vCPU_per_instance) + 1        (N+1 for HA tiers)
min_instances = 2 for HA (one per zone), 1 for cost tier / non-prod
max_instances = instances × 2 (autoscaling ceiling; quota check in Phase 8)
```
Memory per instance = runtime baseline + per-request working set × concurrent requests + in-process cache. Node API ≈ 150 MB + 2 MB × concurrency; JVM ≈ 512 MB–1 GB baseline; Python ≈ 100 MB per worker process. Pick the smallest instance/memory class that holds it with 30 % headroom.

**Real-time connections**

```
memory_ws = connections × 50–100 KB           (plus the pub/sub backbone when > 1 instance)
```
More than one instance means a shared pub/sub (managed cache with pub/sub, or a message service) so events reach every instance.

**Database**

```
QPS         = RPS_peak × q
writes/s    = QPS × w
connections = max_instances × pool_size_per_instance   → must be < engine max_connections, else add a pooler
IOPS_est    = QPS × 1.2 (indexes, WAL/redo)           → informs storage class
storage_GB  = current_GB + G_month × H, × 1.3 (indexes, bloat, logs), minimum the engine's floor
```
Instance class: start at the smallest with enough connections and memory to cache the working set (≈ hot table + index size); HA tiers add a synchronous standby in another zone; read replicas only when reporting queries are heavy and the developer confirmed it.

**Object storage and egress**

```
storage_GB_month = F_day × S_file × R_days / 1 GiB  (steady state) or F_day × S_file × 30 × H for retain-forever
egress_GB_month  = downloads_day × S_file × 30 / 1 GiB   (served via CDN where it reduces cost)
```

**Bandwidth**

```
Mbps_peak = RPS_peak × (S_req + S_resp) × 8 / 1e6
```

**Logs and monitoring**

```
log_GB_month = RPS_avg × L_bytes × 2.63e6 s / 1 GiB,  RPS_avg ≈ RPS_peak / M / 3   (24 h spread)
metrics: per instance ≈ 20–50 custom series; alarms ≈ 10–20 per environment
```
Retention: 30 days hot for non-prod, 90 days hot + archive to object storage for prod unless compliance says otherwise.

**Backups**

```
backup_GB = db_GB × (1 + daily_change_ratio × retention_days)   daily_change_ratio ≈ 0.05
```
Plus object-storage versioning or replication if files must survive deletion.

**Background jobs**

```
worker_vCPU = sum(jobs_per_hour × avg_seconds) / 3600 / ρ
```
Separate the worker process from the API so a slow job never starves requests.

## Headroom and rounding

Apply headroom once (ρ and N+1), not at every step. Round up to the provider's actual sizes in the adapter, and show both the computed and the chosen value. State which lines are *sensitive* (a 2× change in input changes the choice) so the developer knows which numbers deserve a load test.

## Worked example

Inputs: U_dau 5,000; C_peak 600 (12 %); r 4; M 2; k 100 (Node, conservative); ρ 0.6; q 5; w 0.2; pool 10; S_resp 10 KB; S_req 1 KB; L_bytes 1,000; G_month 2 GB; H 12; current db 5 GB; F_day 300 files × 2 MB, retained 3 years.

```
RPS_peak    = 600 × 4 / 60 × 2             = 80 rps
vCPU_needed = 80 / (100 × 0.6)             = 1.33 vCPU
instances   = ceil(1.33 / 2) + 1           = 2 (2 vCPU each), min 2, max 4   [HA tier]
QPS         = 80 × 5 = 400;  writes/s = 80;  connections = 4 × 10 = 40
storage_GB  = (5 + 2 × 12) × 1.3           = 38 GB → provision 50 GB
Mbps_peak   = 80 × 11,000 × 8 / 1e6        = 7 Mbps
log_GB      = (80/2/3) × 1,000 × 2.63e6 / 1.07e9 ≈ 33 GB/month
files       = 300 × 2 MB × 1,095 days      ≈ 640 GB at end of retention; year-1 ≈ 215 GB
backup_GB   = 38 × (1 + 0.05 × 14)         ≈ 65 GB
```
Sensitive lines: `k` (no load test) and `r` (assumed). Recommend a load test confirming ≥ 100 rps/vCPU at p95 < 300 ms and ≤ 40 database connections at 80 rps.

## Non-production sizing

DEV/QA: 1 instance, smallest class, single zone, database smallest class with 7-day backups, auto-stop or scheduled stop when the provider supports it. UAT: production shape (same topology) at the production minimum sizes, so performance and failover behaviour can be rehearsed; may be single-zone if the developer accepts not rehearsing failover.
