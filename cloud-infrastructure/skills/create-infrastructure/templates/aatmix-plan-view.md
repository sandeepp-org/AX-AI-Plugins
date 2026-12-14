# <Environment> infrastructure plan

Project: <name> · Environment: <name> (<Production | not Production>) · Provider: <p> · Region: <r> · Attempt: <n> · Deployment plan: DARCH version <v> · Preview: <change set / what-if / reconcile plan>, made <time>

## 1. What this plan does
<Three lines at most. Say here when the templates in section 8 are longer than the view keeps.>

## 2. Assumptions
| Assumption | Basis | If it is wrong |
|---|---|---|

## 3. This environment's architecture and cost
<The resources by layer, as DARCH approves them for this environment.>

| Line | Quantity and formula | Unit price | Monthly | Price source | Read on |
|---|---|---|---|---|---|

Monthly total: <sum> · Unverified lines: <None / list>

## 4. What already exists (left untouched)
| Resource | Type | Why it matters to this plan |
|---|---|---|

Quotas and limits checked: <list> · Could not be checked: <None / list with the reason>

## 5. Changes
| Add | Modify | Replace | Remove | Touching existing resources |
|---|---|---|---|---|
| | | | | 0 (must be 0) |

| Layer | Action | Name | Native type | Reason |
|---|---|---|---|---|

**Replacements and removals:** <None / one sentence each>

Not previewed: <None / the part, and the change expected from the template>

## 6. Rollback path
<One paragraph: what the provider rolls back by itself, and what a person does.>

## 7. Access used
<Variable names only.>

## 8. Templates and parameters
<Each file in full, in its own fenced block under its path. No secret value.>
