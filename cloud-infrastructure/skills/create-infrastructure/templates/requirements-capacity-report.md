# Requirements and Capacity Planning Report — <application name>

Date: <YYYY-MM-DD> · Based on: analysis/application-analysis.md (<sha256 short>) · Consulted: <developer name(s) as stated>

## 1. Platform requirements
| Item | Value | Source (Developer / Code / Assumed) |
|---|---|---|
| Purpose and users | | |
| Business criticality | | |
| User geography | | |
| Access model (public / private / hybrid) | | |
| Regulatory / contractual obligations | | |
| Data residency | | |
| Existing infrastructure (protected) | | |
| Preferred provider and regions | | |
| Budget expectation (monthly, range) | | |
| Technology constraints | | |

## 2. Load profile (12-month horizon)
| Item | Today | 12 months | Source |
|---|---|---|---|
| Registered users | | | |
| Daily active users | | | |
| Peak concurrent users | | | |
| Requests per active user per minute | | | |
| Peak requests per second | | | |
| Peak transactions per hour | | | |
| Average request / response size | | | |
| Database workload profile | | | |
| Files: uploads/day, size, retention, downloads/day | | | |
| Background jobs | | | |
| Data growth per month | | | |
| Peak multiplier and seasonality | | | |

## 3. SLA and reliability
| Item | Required | Implication |
|---|---|---|
| Availability target | | |
| Latency (p95) | | |
| RTO | | |
| RPO | | |
| Backup retention | | |
| Disaster recovery scope | | |
| Maintenance windows | | |
| HA in non-production | | |
| Compliance evidence | | |
| Operations and alerting | | |

## 4. Capacity plan
| Quantity | Formula | Inputs | Result | Chosen (rounded) | Sensitive? |
|---|---|---|---|---|---|
| Peak RPS | C_peak × r / 60 × M | | | | |
| vCPU needed | RPS / (k × ρ) | | | | |
| Instances (min / max) | | | | | |
| Memory per instance | | | | | |
| DB QPS / writes per s | | | | | |
| DB connections at peak | | | | | |
| DB storage (year 1) | | | | | |
| Object storage (year 1) | | | | | |
| Egress per month | | | | | |
| Bandwidth peak | | | | | |
| Logs per month | | | | | |
| Backup storage | | | | | |
| Worker vCPU | | | | | |

Load test recommended: <yes/no>. It must confirm: <three numbers>.

## 5. Assumptions awaiting confirmation (G1)
| # | Assumption | Rationale | Impact if wrong | Status |
|---|---|---|---|---|

Confirmation: <approver name as stated> on <date-time>: "<verbatim>" · Approval record: approvals/01-G1-assumptions.md
