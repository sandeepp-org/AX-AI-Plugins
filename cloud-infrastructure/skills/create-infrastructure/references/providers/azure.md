# Azure adapter

Native provisioning: **Bicep** compiled to ARM templates, deployed as resource-group or subscription deployments, with **what-if** previews and **Deployment Stacks** for lifecycle control and deny settings. Management: Azure CLI (`az`), Azure SDKs, Azure Resource Manager REST, Azure Resource Graph, and the Azure MCP server when configured. Excluded: Terraform, Pulumi, Crossplane and any transpiler that is not Bicep → ARM.

Contents: 1 Tooling · 2 Identity · 3 Regions · 4 Capabilities · 5 Service mapping · 6 Pricing · 7 Inspection · 8 Templates · 9 Validation · 10 Preview · 11 Provisioning · 12 Rollback · 13 Inventory · 14 Decommission · 15 Protection · 16 Gotchas

## 1. Native technology and tooling

- `az --version` ≥ 2.60; `az bicep version` (install/upgrade with `az bicep install`/`upgrade`). Credentials from `az login` (user, service principal or managed identity); never ask for secrets.
- Lint: the Bicep linter runs during `az bicep build` (configure `bicepconfig.json` at `deploy/azure/`); `az deployment group validate` for ARM-level validation; what-if for the preview.
- Parameters: `.bicepparam` files per environment (`using './main.bicep'`).

## 2. Account and identity validation (read-only)

```
az account show                      # tenant, subscription, user/SP
az account list --output table
az ad signed-in-user show            # for users; for SPs: az ad sp show --id <appId>
az role assignment list --assignee <objectId|upn> --all --include-inherited --output table
az provider list --query "[?registrationState=='Registered'].namespace" --output tsv
```
Deployment needs at least `Contributor` on the target resource group(s) plus `User Access Administrator` (or `Role Based Access Control Administrator`) if the templates create role assignments for managed identities; `Owner` at subscription scope if the templates create resource groups. Report what is missing by name.

## 3. Region and zone discovery

```
az account list-locations --query "[?metadata.regionType=='Physical'].{name:name,display:displayName,zones:availabilityZoneMappings}" --output table
az vm list-skus --location <loc> --size <family> --output table          # restrictions column shows zone/quota limits
az postgres flexible-server list-skus --location <loc> --output table
az containerapp env workload-profile list-supported --location <loc>
az vm list-usage --location <loc> --output table                         # compute quotas
az network list-usages --location <loc> --output table
```

## 4. Capability validation

| Requirement | Check |
|---|---|
| PostgreSQL/MySQL version and zone-redundant HA | `az postgres flexible-server list-skus --location <loc>` (`supportedHaMode`, `zoneRedundantHaSupported`) |
| Container Apps in region, workload profiles | `az containerapp env workload-profile list-supported --location <loc>` |
| Availability zones | `availabilityZoneMappings` in `list-locations`; not all regions have zones |
| Redis tier | `az redis list-skus`? (not available) → `az provider show -n Microsoft.Cache --query "resourceTypes[?resourceType=='redis'].locations"`; Azure Managed Redis via `Microsoft.Cache/redisEnterprise` locations |
| Private endpoints for a service | `az network private-link-resource list --type <type> --name <n> -g <rg>` on an existing resource, or the provider's documented support |
| Front Door Premium / WAF managed rules | global service; confirm the subscription is not restricted by policy: `az policy assignment list --disable-scope-strict-match` |
| Key Vault, Log Analytics retention | regional, universally available; retention up to 730 days interactive + archive |

Gap protocol: `provider-adapter-contract.md`. Substitutes: a paired region with zones; App Service instead of Container Apps where Container Apps lacks a feature; Azure SQL instead of Flexible Server when the engine is negotiable.

## 5. Service mapping

| Model requirement | Default native service | Choose instead when |
|---|---|---|
| `http-service` container | Azure Container Apps (Consumption workload profile in non-prod, Dedicated D-series in prod when steady load) with built-in ingress | App Service for Containers when the team prefers slots and app settings; AKS only for existing Kubernetes operators; Azure Functions for function-shaped code |
| `static-site` | Azure Static Web Apps (Standard for custom auth/SLA) | Storage static website + Front Door when a CDN/WAF is needed anyway |
| `worker` | Container Apps service with KEDA scale rule (queue length), min 0–1 | Container Apps Job (event-driven) |
| `scheduled-job` | Container Apps Job, cron trigger | Functions timer trigger |
| `realtime-gateway` | Azure Web PubSub (or SignalR Service) with the API as backend | Container Apps with session affinity for small fan-out |
| `relational` PostgreSQL | Azure Database for PostgreSQL Flexible Server (zone-redundant HA in prod; Burstable B-series in non-prod) | Azure SQL Database when the engine is SQL Server |
| `key-value-cache` | Azure Cache for Redis Basic C0 (non-prod) / Standard C1+ (prod); Azure Managed Redis where offered | – |
| `object-storage` | Storage account (StorageV2, Hot, private, versioning, lifecycle) | Premium block blob for high IOPS |
| `message-queue` | Azure Service Bus Standard (queues, topics, DLQ) | Storage Queues for simple, cheap queues |
| `search` | Azure AI Search Basic/Standard | PostgreSQL full-text for small needs |
| `secret-store` | Key Vault (RBAC model, soft delete + purge protection) | – |
| Ingress TLS, WAF, CDN, DNS | Front Door Standard/Premium (managed certs, WAF, caching) in front of Container Apps; Azure DNS | Application Gateway v2 WAF when regional, VNet-internal ingress is required |
| Egress | NAT Gateway on the application subnet; Private Endpoints for Key Vault, Storage, Flexible Server | – |
| Identity | user-assigned managed identity per component; RBAC roles scoped to the resource | – |
| Observability | Log Analytics workspace + Application Insights (workspace-based); Azure Monitor alerts; action group (email/webhook); workbooks | – |
| Budget | Cost Management budget on the resource group, alerts at 80/100 % | – |
| Backup | Flexible Server automated backups (7–35 days, geo-redundant optional); Azure Backup vault for blobs when needed | – |

**Sizing translation.** Container Apps: CPU 0.25–4 vCPU with memory 2× (Consumption) in 0.25 steps; prod replicas min 2 (zone redundancy requires a VNet-integrated environment with `zoneRedundant: true`). Flexible Server: `Standard_B1ms`/`B2s` non-prod; `Standard_D2ds_v5`+ prod; storage in fixed sizes (32 GiB upward), IOPS scale with size or Premium SSD v2 where supported. Redis C0 (250 MB) non-prod; C1 (1 GB) Standard with replica prod.

## 6. Pricing integration

Azure Retail Prices API (public, no auth) through `scripts/price-azure.mjs`:

```
node <skill>/scripts/price-azure.mjs \
  --filter "serviceName eq 'Azure Database for PostgreSQL' and armRegionName eq 'southeastasia' and armSkuName eq 'Standard_D2ds_v5' and priceType eq 'Consumption'" \
  --currency USD --out deploy/bom/evidence/pg-d2ds-v5.json
node .../price-azure.mjs --filter "serviceName eq 'Azure Container Apps' and armRegionName eq 'southeastasia'" --out deploy/bom/evidence/aca.json
node .../price-azure.mjs --filter "serviceName eq 'Azure Front Door Service' and skuName eq 'Standard'" --out deploy/bom/evidence/afd.json
```
Fields to record: `meterId`, `meterName`, `productName`, `skuName`, `armSkuName`, `unitOfMeasure`, `retailPrice`, `type` (take `Consumption`; `Reservation` rows are the optional commitments; ignore `DevTestConsumption` unless the subscription is Dev/Test). Pitfalls: `armRegionName` is lowercase no-space (`southeastasia`); some services are `Global` (Front Door, DNS); Container Apps prices are per vCPU-second and GiB-second plus requests, so convert with the formula on the line; Flexible Server storage and backup are separate meters; tiered meters (bandwidth, storage) need the tier matching the quantity. Reservation prices come with `reservationTerm`; show the break-even in the optional table.

Shareable estimate: Azure Pricing Calculator saved estimate link in `bom.json`.

## 7. Infrastructure inspection (read-only)

```
az group list --output table
az resource list --tag app=<slug> --output table
az graph query -q "Resources | where tags['managed-by'] == 'ax-skills-cloud-deployment' | project name, type, resourceGroup, tags"
az network vnet list -o table ; az network dns zone list -o table ; az network private-dns zone list -o table
az acr list -o table ; az acr repository show-tags -n <acr> --repository <repo>
az keyvault list -o table ; az postgres flexible-server list -o table ; az storage account list -o table
az containerapp env list -o table ; az afd profile list -o table
az policy assignment list --disable-scope-strict-match -o table
az lock list -o table
```
Naming conflicts: `az group exists -n rg-<slug>-<env>`; `az storage account check-name -n <name>`; `az keyvault check-name --name <name>` (also catches soft-deleted vaults: `az keyvault list-deleted`); `az postgres flexible-server show -n <name> -g <rg>` (expect not found); `az containerapp show`.

## 8. Template conventions

```
deploy/azure/
├── bicepconfig.json
├── bicep/
│   ├── main.bicep                 targetScope = 'subscription': creates rg-<slug>-<env> (or consumes an existing one) and calls the layer modules
│   ├── modules/00-foundation.bicep  VNet, subnets (apps delegated to Microsoft.App/environments, data delegated to Microsoft.DBforPostgreSQL/flexibleServers, private-endpoints), NSGs, NAT gateway, private DNS zones, Log Analytics, user-assigned identities, ACR (if absent)
│   ├── modules/10-data.bicep        Flexible Server + HA + backup, Redis, storage account + containers + lifecycle, Service Bus, Key Vault (RBAC) + secret *names* only, role assignments for identities
│   ├── modules/20-application.bicep Container Apps environment (zone-redundant in prod), container apps with secret refs to Key Vault via identity, scale rules, jobs
│   └── modules/30-edge-observability.bicep  Front Door profile/endpoint/origin/route/WAF policy, DNS records, Application Insights, alert rules, action group, budget
└── parameters/<env>.bicepparam    non-secret values; ids of protected existing resources (existingVnetId, existingDnsZoneId, …)
```
- Names: resource group `rg-<slug>-<env>`; resources `<slug>-<env>-<component>` with the type abbreviation where Azure requires a specific form (storage accounts: lowercase alphanumeric ≤ 24, `st<slug><env><rand>` deterministic with `uniqueString(resourceGroup().id)`).
- Tags on every resource via a shared `tags` object: `app`, `env`, `owner`, `managed-by`, `deployment-record`.
- Secrets: Key Vault secret *shells* are not created from Bicep with values (a `secureString` parameter in a param file is still a file). Container Apps reference secrets with `keyVaultUrl` + `identity`; the owner sets values with `az keyvault secret set` out of band. Flexible Server admin password: use Entra authentication (`authConfig.activeDirectoryAuth: Enabled`, `passwordAuth: Disabled` where the application supports token auth); otherwise generate at deploy time with a `secureString` *parameter supplied interactively* (never written to the param file) and store it in Key Vault from the same deployment.
- Protection: `existing` keyword for protected resources (consume, never declare); `CanNotDelete` locks on data resources; Flexible Server `backup.geoRedundantBackup` as designed; storage `allowBlobPublicAccess: false`, `minimumTlsVersion: 'TLS1_2'`, `supportsHttpsTrafficOnly: true`; Key Vault `enablePurgeProtection: true`.
- Deployment mode always `Incremental`. Never `Complete`.
- Deployment Stacks (`az stack group create`) wrap the deployment when the organisation accepts them: `--deny-settings-mode denyDelete` on the data layer, `--action-on-unmanage detachAll` so removing a resource from the template never deletes it without a separate decision.

## 9. Validation and lint

```
az bicep build --file deploy/azure/bicep/main.bicep            # linter runs here
az bicep build-params --file deploy/azure/parameters/<env>.bicepparam
az deployment sub validate --location <loc> --template-file deploy/azure/bicep/main.bicep --parameters deploy/azure/parameters/<env>.bicepparam
```

## 10. Change preview

```
az deployment sub what-if --location <loc> --name <slug>-<env>-<date>-<hash8> \
  --template-file deploy/azure/bicep/main.bicep --parameters deploy/azure/parameters/<env>.bicepparam \
  --result-format FullResourcePayloads > deploy/reports/<date>-<env>.whatif.txt
```
Change types: `Create`, `Modify`, `Delete` (**Remove**), `Deploy`, `NoChange`, `Ignore`. Bicep/ARM has no explicit "replace": a property marked as requiring recreation shows as `Modify`; check the documented immutable properties (SKU family changes on Redis, storage account kind, Flexible Server version downgrades) and call them out as **Replace**. The G5 record names the what-if file hash and the deployment name; execution uses the same template and parameter hashes with `--name` equal to that deployment name.

## 11. Provisioning and status

```
az deployment sub create --location <loc> --name <same name> --template-file ... --parameters ... --rollback-on-error
az deployment sub show --name <name> --query properties.provisioningState
az deployment operation sub list --name <name> --query "[?properties.provisioningState=='Failed'].{r:properties.targetResource.id,e:properties.statusMessage}" 
```
Or with stacks: `az stack sub create --name <slug>-<env> --location <loc> --template-file ... --parameters ... --deny-settings-mode denyDelete --action-on-unmanage detachAll --yes`.
Expected durations: foundation 5–10 min; data 10–20 min (Flexible Server HA 10–15); application 5–10 min; edge 10–30 min (Front Door propagation, managed certificate issuance up to an hour on first custom domain). Provisioning states: `Succeeded`, `Failed`, `Canceled`. A failed incremental deployment leaves successfully created resources in place; the next deployment of the same template continues from there.

## 12. Rollback and recovery

- `--rollback-on-error` redeploys the last successful deployment of the same name/scope when the new one fails.
- Deliberate rollback: redeploy the previous template + param hashes (previous deployment record) through what-if and G6.
- Application rollback: Container Apps revisions, `az containerapp ingress traffic set --revision-weight <prev>=100`.
- Data: `az postgres flexible-server backup list` / point-in-time restore creates a new server (`az postgres flexible-server restore`); switch the connection string via Key Vault secret, never delete the old server in the same step.
- Drift: `what-if` against the live state shows any out-of-band change as `Modify`; report before updating.

## 13. Resource inventory

```
az stack sub show --name <slug>-<env> --query resources[].id      # if stacks are used
az deployment sub show --name <name> --query properties.outputResources[].id
az graph query -q "Resources | where tags['deployment-record'] == '<id>' | project id, type"
```

## 14. Decommissioning

Reverse layer order via what-if'd deployments that remove resources, or `az stack sub delete --name ... --action-on-unmanage deleteResources` **only** for non-data layers; data layer stays `detachAll`. Before data: final backup (`az postgres flexible-server backup create`), storage account soft-delete confirmed; remove locks only after the typed approval. Key Vaults go to soft-deleted state and are purged only if the approval says so. Afterwards, Resource Graph by record id lists remaining resources; orphans are asked about.

## 15. Existing-resource protection mechanisms

Management locks (`CanNotDelete`), Deployment Stack deny settings, Incremental mode only, `existing` references, Key Vault purge protection, Flexible Server delete protection via lock, Azure Policy deny effects where the organisation has them. Adopting an existing resource into the templates is its own operation with its own approval.

## 16. Known limits and gotchas

- Container Apps environments need a delegated subnet: /27 minimum for workload profiles (recommend /23), /23 for consumption-only; zone redundancy only with VNet integration and at creation time.
- Flexible Server private access requires a delegated subnet and a private DNS zone linked to the VNet, or Private Endpoints (the newer model); pick one per environment.
- Key Vault names are globally unique and soft-deleted vaults keep the name; recreation fails until purged or recovered.
- What-if produces noise on some properties (identity, tags with defaults); read the full payload before calling something a Modify.
- Deployment history is capped at 800 per scope; name deployments with a date so cleanup is possible.
- Resource providers must be registered (`az provider register -n Microsoft.App`); registration is a change that needs a yes but is harmless.
- Front Door custom domains need a TXT validation record and the managed certificate can take up to an hour.
- Regional SKU restrictions and quota per VM family show up in `list-skus` `restrictions`; check before promising a size.
- `az deployment group create --mode Complete` deletes everything not in the template. Do not use it.
