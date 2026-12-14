# Developer consultation

The developer knows the product; you know the cloud. Ask only what the code cannot tell you, in groups small enough to answer in one reply, and translate every answer into its infrastructure consequence so the developer learns why it matters.

## Ground rules

- One group per message; three to six questions; each with a suggested default where a default is reasonable.
- Skip any question Phase 1 already answered (say "the code shows X, so I will assume X unless you object").
- When the developer says "I don't know", propose a specific assumption with a one-line rationale, label it *Assumed*, and move on. Confirmation of all assumptions comes at G1.
- Prefer ranges and orders of magnitude over false precision. "Between 500 and 2,000 daily users" is a better answer than a guessed 1,234.
- Explain cost and architecture implications as you go, briefly: "99.9% means one zone outage per year is tolerable; 99.99% means two zones and a managed database with automatic failover, roughly doubling the database line."

## Group 1 — Platform

| Question | Why it matters | Reasonable default |
|---|---|---|
| What does the application do, in one sentence, and who uses it? | Sets criticality and user profile | – |
| How critical is it: internal tool, customer-facing, revenue-bearing, safety-related? | Drives SLA tier and redundancy | customer-facing |
| Where are the users (countries/regions)? | Region choice, latency, CDN | one region near most users |
| Is it public, private (VPN/corporate), or mixed? | Edge design, WAF, private connectivity | public with TLS |
| Regulatory or contractual obligations (personal data, health, finance, education records, government)? | Encryption, logging, residency, retention | personal data present |
| Data residency: must data stay in a country or region? | Region and backup-region constraints | same region as users |
| Existing cloud accounts, networks, DNS zones, identity providers, registries? | Protected resources; reuse rather than recreate | none |
| Preferred provider and regions, and why? | Skip provider selection if settled | – |
| Budget expectation per month (range), per environment if known? | Shapes the option set | – |
| Technology constraints (must use a specific database engine, container platform, mail provider, AI model region)? | Capability validation | none |

## Group 2 — Load

Ask for the application as it will be in 12 months, and note today's numbers separately if they differ.

| Question | Why it matters | How to help them answer |
|---|---|---|
| Total registered users; daily active users | Concurrency and storage scale | registrations × typical 10–30 % daily activity |
| Peak concurrent users and when peaks happen | Compute sizing | "how many people use it at the busiest hour of the busiest day" |
| Requests per user per minute while active (page views + API calls) | Converts concurrency to request rate | typical web app 2–6; dashboard with polling 10–20 |
| Expected requests per second at peak, if known from logs | Overrides the derived number | from the current host's metrics |
| Peak transaction volume (orders, submissions, uploads per hour) | Database write load and job volume | – |
| Average request and response payload size | Bandwidth and egress | typical JSON API 2–20 KB response |
| Database workload: read-heavy, write-heavy, reporting queries | Instance class, replicas, IOPS | – |
| Files: uploads per day, average size, retention, downloads per day | Object storage, egress, CDN | – |
| Background jobs: kinds, frequency, duration, concurrency | Worker sizing, queues | – |
| Data growth per month (rows or GB) | Storage and backup growth | – |
| Peak-to-average multiplier and seasonal patterns (term start, month end, campaigns) | Autoscaling bounds, reserved vs on-demand | 3× for business apps, 10× for campaign-driven |
| Batch or scheduled spikes (nightly imports, report generation) | Separate compute path | – |

## Group 3 — SLA and reliability

| Question | Why it matters | Implication to state |
|---|---|---|
| Target availability (99 %, 99.9 %, 99.95 %, 99.99 %) | Zones, redundancy, failover | 99.9 % ≈ 8.8 h/year down; 99.99 % ≈ 53 min/year and needs multi-zone everything |
| Latency expectation (p95) for key actions | Compute class, cache, region | – |
| RTO: how long may it be down after a disaster? | Hot/warm/cold standby | minutes → multi-zone with failover; hours → restore from backup |
| RPO: how much data may be lost? | Backup frequency, replication | minutes → continuous backup / sync replica; 24 h → nightly snapshot |
| Backup retention (days) and any legal retention | Backup storage line | 7–35 days typical |
| Disaster recovery: same-region multi-zone, or a second region? | Doubles data layer cost if cross-region | – |
| Maintenance windows acceptable? | Managed service patching | weekly off-hours window |
| High availability required in non-production? | Usually not | no |
| Compliance evidence needed (audit logs, access reviews, encryption attestations)? | Logging retention, key management | – |
| Who operates it after go-live, and what alerting do they want? | Monitoring depth, on-call integration | email + one chat channel |

## Group 4 — Capacity confirmation

After computing with `capacity-planning.md`, present the inputs → formula → result table and ask the developer to confirm or correct each *Assumed* row. Offer a load test when any of these hold: no production metrics exist, peak RPS > 50, real-time connections > 1,000, or the database is write-heavy. Name the three numbers the test must confirm (requests per second per vCPU, p95 latency at target load, database connections at peak).

## Recording

Write every answer and assumption into `requirements/requirements-and-capacity.md` with its source (`Developer`, `Code`, `Assumed`). G1 is the developer's written confirmation of that document's assumptions table.
