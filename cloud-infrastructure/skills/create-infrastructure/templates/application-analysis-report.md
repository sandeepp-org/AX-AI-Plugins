# Application Analysis Report — <application name>

Date: <YYYY-MM-DD> · Repository: <path or URL> · Commit: <sha> · Analyst: ax-skills-cloud-deployment skill · Scope: <whole repository | parts accessible>

## 1. Summary
<Five lines: what the application is, how it is built, what it needs to run, what is unknown.>

## 2. Findings

| Area | Finding | Evidence (file) | Deployment impact | Confidence |
|---|---|---|---|---|
| Application architecture | | | | Verified / Assumed |
| Runtime and build | | | | |
| Processes (API, worker, scheduler, real-time) | | | | |
| HTTP, ports, health checks | | | | |
| Authentication and authorisation | | | | |
| Database | | | | |
| Caching | | | | |
| Object / file storage | | | | |
| Background jobs and schedulers | | | | |
| Queues and events | | | | |
| External integrations | | | | |
| Email / push / notifications | | | | |
| AI / ML workloads | | | | |
| Containerisation | | | | |
| Configuration (non-secret names) | | | | |
| Secrets (names only) | | | | |
| Existing deployment / CI-CD | | | | |
| Logging and observability | | | | |
| Tests and load evidence | | | | |
| Security findings (e.g. committed secret locations) | | | | |

## 3. Components identified
| Component | Kind | Runtime | Port | Health path | Stateless? | Depends on |
|---|---|---|---|---|---|---|

## 4. Data stores identified
| Store | Kind | Engine / version | Access pattern | Size hints | Backup needs |
|---|---|---|---|---|---|

## 5. Unknowns for the developer
| # | Question | Why it matters | Default if unanswered |
|---|---|---|---|

## 6. Deployment-relevant risks
<Bullets: single points of failure, local disk state, hard-coded hosts, missing health checks, etc.>
