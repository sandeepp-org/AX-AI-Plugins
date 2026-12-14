# Prerequisite Validation — <application> — <environment>

Date: <YYYY-MM-DD> · Provider: <p> · Account/subscription/project: <id or masked> · Region: <r> · Caller: <principal>

| # | Check | Command | Result (excerpt) | Status (OK / Needs action / Protected existing) | Action / owner |
|---|---|---|---|---|---|
| 1 | Identity and account | | | | |
| 2 | Permissions for deployment | | | | |
| 3 | Region and zones | | | | |
| 4 | Required services enabled | | | | |
| 5 | Quotas vs requirement | | | | |
| 6 | Existing networks | | | | |
| 7 | Existing DNS zones / certificates | | | | |
| 8 | Existing registries and image for release | | | | |
| 9 | Existing data stores / secret stores | | | | |
| 10 | Naming conflicts | | | | |
| 11 | Organisational policies / guardrails | | | | |
| 12 | Secret names required vs present | | | | |

## Protected existing resources (consumed by parameters, never declared)
| Resource | Type | Id / name | Role in design |
|---|---|---|---|

## Needs action before deployment
| # | Action | Owner | Status |
|---|---|---|---|

Acknowledged (G3): <approver> on <date-time>: "<verbatim>" · Record: approvals/<NN>-G3-prerequisites.md
