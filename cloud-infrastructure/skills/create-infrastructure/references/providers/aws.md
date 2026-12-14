# AWS adapter

Native provisioning: **AWS CloudFormation** (YAML templates, change sets, stack policies). Management: AWS CLI v2, AWS SDKs, the CloudFormation and Pricing APIs, and, when the session has them configured, the official AWS MCP servers (CloudFormation, Pricing, Documentation). Excluded: Terraform, Pulumi, Crossplane, CDK and SAM synthesisers (SAM-transformed templates are still CloudFormation and may be used when the application is serverless; say so in the document).

Contents: 1 Tooling · 2 Identity · 3 Regions · 4 Capabilities · 5 Service mapping · 6 Pricing · 7 Inspection · 8 Templates · 9 Validation · 10 Preview · 11 Provisioning · 12 Rollback · 13 Inventory · 14 Decommission · 15 Protection · 16 Gotchas

## 1. Native technology and tooling

- `aws --version` ≥ 2.15. Credentials from the CLI's own chain (profile, SSO, environment, instance role); never ask for keys. Set `AWS_PROFILE` / `--profile` and `--region` on every command and show them in the report.
- Lint: `cfn-lint` (`pipx install cfn-lint`) and `aws cloudformation validate-template`. If `cfn-lint` is absent, say so and rely on validate-template plus the change set.
- Optional: `cfn-guard` for policy-as-code rules; AWS MCP servers when configured (treat their output as the same evidence class as CLI output).

## 2. Account and identity validation (read-only)

```
aws sts get-caller-identity --profile <p>
aws iam list-attached-user-policies --user-name <u>   # or list-attached-role-policies for the assumed role
aws iam simulate-principal-policy --policy-source-arn <arn> --action-names cloudformation:CreateChangeSet ecs:CreateService rds:CreateDBInstance ... --resource-arns '*'
aws organizations describe-organization              # may be denied; report "not visible", not "none"
```
Report the account id, the principal, and which deployment actions the simulation marked `implicitDeny`.

## 3. Region and zone discovery

```
aws ec2 describe-regions --all-regions --query "Regions[?OptInStatus!='not-opted-in'].RegionName"
aws ec2 describe-availability-zones --region <r> --query "AvailabilityZones[].{Name:ZoneName,Id:ZoneId,State:State}"
aws ec2 describe-instance-type-offerings --region <r> --location-type availability-zone --filters Name=instance-type,Values=<type>
aws rds describe-orderable-db-instance-options --region <r> --engine postgres --engine-version <v> --db-instance-class <class> --query "OrderableDBInstanceOptions[].{Class:DBInstanceClass,MultiAZ:MultiAZCapable,Storage:StorageType}"
aws service-quotas get-service-quota --region <r> --service-code <code> --quota-code <code>   # e.g. ec2 L-1216C47A (vCPU on-demand), elasticloadbalancing L-53DA6B97 (ALBs), vpc L-F678F1CE (VPCs), ec2 L-0263D0A3 (EIPs)
```
Use zone *ids* (`apse1-az1`) in the document when zone names must be comparable across accounts.

## 4. Capability validation

| Requirement | Check |
|---|---|
| Relational engine + version | `aws rds describe-db-engine-versions --engine postgres --engine-version 16` in the region |
| Instance/compute class | `describe-instance-type-offerings`; Fargate CPU/memory combinations are fixed (see §5) |
| Multi-AZ, PITR, deletion protection | `describe-orderable-db-instance-options` MultiAZCapable; PITR is automated backups with retention ≥ 1 |
| Managed TLS | ACM public certificates in the region (ALB) and in `us-east-1` (CloudFront) |
| Private connectivity to AWS services | `aws ec2 describe-vpc-endpoint-services --region <r>` for `ecr.api`, `ecr.dkr`, `logs`, `secretsmanager`, `s3` |
| WAF | AWS WAFv2 regional scope available in all commercial regions; CloudFront scope only via `us-east-1` |
| Secret store | Secrets Manager / SSM Parameter Store in region |
| Cache | `aws elasticache describe-cache-engine-versions`; Serverless availability per region via docs, confirm with a `describe-serverless-caches` call |
| Log retention | CloudWatch Logs retention up to 10 years; set explicitly |

Gap protocol: `provider-adapter-contract.md` §Capability validation. Usual substitutes: another region in the same geography; Aurora when an RDS feature is missing; EC2 Auto Scaling when a Fargate combination is unavailable.

## 5. Service mapping

| Model requirement | Default native service | Choose instead when |
|---|---|---|
| `http-service` container | ECS on Fargate behind an ALB | App Runner for the smallest apps with no VPC-only data stores; Lambda + API Gateway when the code is already function-shaped; EKS only when the team runs Kubernetes already |
| `static-site` | S3 (private, OAC) + CloudFront | Amplify Hosting if the team wants Git-driven builds |
| `worker` | ECS Fargate service without a load balancer, scaled on queue depth | Lambda for short, event-driven work |
| `scheduled-job` | EventBridge Scheduler → ECS RunTask or Lambda | – |
| `realtime-gateway` | ECS Fargate + ALB with stickiness + ElastiCache pub/sub for fan-out | API Gateway WebSocket when the protocol fits |
| `relational` PostgreSQL/MySQL | RDS (Multi-AZ instance for HA tiers) | Aurora when throughput, replicas or storage growth exceed RDS comfort, or for Aurora Serverless v2 in low-duty environments |
| `key-value-cache` | ElastiCache for Redis (Serverless in non-prod; node-based with replica in prod) | – |
| `object-storage` | S3 with Block Public Access, versioning, lifecycle, SSE | – |
| `message-queue` | SQS (+ DLQ); SNS / EventBridge for fan-out | – |
| `search` | OpenSearch Service | PostgreSQL full-text when the requirement is small |
| `secret-store` | Secrets Manager (rotation-capable) ; SSM Parameter Store SecureString for cheap static secrets | – |
| Ingress TLS, WAF, CDN, DNS | ALB + ACM; AWS WAFv2; CloudFront; Route 53 | – |
| Egress | NAT Gateway (one per AZ in HA tiers, one in cost tier) + VPC endpoints for ECR/S3/Logs/Secrets to cut NAT traffic | VPC endpoints only, when no internet egress is required |
| Identity | one IAM task role + one execution role per component, least privilege | – |
| Observability | CloudWatch Logs (JSON), Container Insights, CloudWatch alarms, dashboards; X-Ray optional | – |
| Budget | AWS Budgets with alert at 80 % and 100 % | – |
| Backup | RDS automated backups + snapshots; AWS Backup plan for cross-region copies | – |

**Sizing translation.** Fargate task sizes come in fixed pairs: 0.25 vCPU (0.5–2 GB), 0.5 vCPU (1–4 GB), 1 vCPU (2–8 GB), 2 vCPU (4–16 GB), 4 vCPU (8–30 GB). Round the capacity plan up to the next pair. RDS: `db.t4g.micro/small/medium` for non-prod and light prod; `db.m7g`/`db.r7g` for prod with a cache-miss-heavy working set; Multi-AZ doubles instance cost. ElastiCache: `cache.t4g.micro` non-prod; `cache.m7g.large` with a replica for prod. ALB: one per environment, path/host rules for several components.

## 6. Pricing integration

Price List Query API through `scripts/price-aws.mjs`:

```
node <skill>/scripts/price-aws.mjs \
  --service AmazonECS --filter regionCode=ap-southeast-1 --filter cputype=perCPU --filter operatingSystem=Linux --filter tenancy=Shared \
  --out deploy/bom/evidence/fargate-vcpu.json
node .../price-aws.mjs --service AmazonRDS --filter regionCode=ap-southeast-1 --filter instanceType=db.t4g.medium --filter databaseEngine=PostgreSQL --filter deploymentOption=Multi-AZ --out deploy/bom/evidence/rds-t4g-medium-maz.json
node .../price-aws.mjs --service AmazonEC2 --filter regionCode=ap-southeast-1 --filter group=NGW:NatGateway --out deploy/bom/evidence/nat.json
node .../price-aws.mjs --service AWSELB --filter regionCode=ap-southeast-1 --filter productFamily="Load Balancer-Application" --out deploy/bom/evidence/alb.json
```
Use `--list-attributes` to discover filter fields for a service code, and `--describe` to see distinct values. Pitfalls: the API is served only from `us-east-1`, `eu-central-1` and `ap-south-1` (the script sets `us-east-1`); filter on `regionCode` rather than the human `location` string; EC2 needs `capacitystatus=Used`, `preInstalledSw=NA`, `operatingSystem=Linux`, `tenancy=Shared` to get one row; S3 and data transfer prices are tiered — take the tier the quantity falls in and record it. Service codes: `AmazonEC2`, `AmazonECS`, `AmazonRDS`, `AmazonElastiCache`, `AmazonS3`, `AmazonCloudFront`, `AWSELB`, `AmazonVPC` (NAT in `AmazonEC2`), `AmazonRoute53`, `AWSSecretsManager`, `AmazonCloudWatch`, `awswaf`, `AWSDataTransfer`, `AmazonEKS`, `AWSLambda`, `AmazonApiGateway`, `AmazonSNS`, `AWSQueueService`, `AWSBackup`, `awskms`.

Shareable estimate: AWS Pricing Calculator (calculator.aws); record the saved link in `bom.json` `calculatorLink`.

## 7. Infrastructure inspection (read-only)

```
aws cloudformation list-stacks --stack-status-filter CREATE_COMPLETE UPDATE_COMPLETE ROLLBACK_COMPLETE UPDATE_ROLLBACK_COMPLETE
aws ec2 describe-vpcs ; aws ec2 describe-subnets ; aws ec2 describe-nat-gateways ; aws ec2 describe-addresses
aws route53 list-hosted-zones ; aws acm list-certificates --region <r> ; aws acm list-certificates --region us-east-1
aws ecr describe-repositories ; aws ecr describe-images --repository-name <repo> --image-ids imageTag=<tag>
aws rds describe-db-instances ; aws rds describe-db-clusters ; aws elasticache describe-replication-groups ; aws s3api list-buckets
aws secretsmanager list-secrets ; aws ssm describe-parameters
aws elbv2 describe-load-balancers ; aws ecs list-clusters
aws resourcegroupstaggingapi get-resources --tag-filters Key=app,Values=<slug>
aws organizations list-policies --filter SERVICE_CONTROL_POLICY   # may be denied
```
Naming conflicts: `aws cloudformation describe-stacks --stack-name <slug>-<env>-<layer>` (expect `does not exist`), `aws s3api head-bucket --bucket <name>`, `aws rds describe-db-instances --db-instance-identifier <id>`, `aws secretsmanager describe-secret --secret-id <name>`.

Everything found is protected (`deployment-and-lifecycle.md`). Its ids go into the environment parameter file (`ExistingVpcId`, `HostedZoneId`, `CertificateArn`, …) and the templates use conditions to skip creating what already exists.

## 8. Template conventions

```
deploy/aws/
├── templates/
│   ├── 00-foundation.yaml      VPC, subnets (2+ AZs), route tables, NAT/endpoints, flow logs, KMS key, log groups, ECS cluster, ECR repo (if absent), IAM roles
│   ├── 10-data.yaml            RDS + subnet group + parameter group, ElastiCache, S3 buckets, SQS, Secrets Manager secret shells (no values), backup plan
│   ├── 20-application.yaml     task definitions, services, ALB + listeners + target groups, autoscaling, scheduled tasks
│   ├── 30-edge-observability.yaml  Route 53 records, ACM (DNS validation), CloudFront, WAF, dashboards, alarms, SNS topic for alerts, budget
│   └── stack-policies/10-data.json  deny Update:Replace and Update:Delete on data resources
├── parameters/<env>.json       CloudFormation Parameters array; non-secret only; ids of protected existing resources
└── deployments/<env>.deployment.json
```
- Stack names `<slug>-<env>-<layer>`; resource names `<slug>-<env>-<component>`; export names `<slug>-<env>-<Key>`. Cross-layer values via Outputs → SSM parameters (`/<slug>/<env>/<key>`) read with dynamic references, which avoids export lock-in on updates; Exports are acceptable for stable ids like VpcId.
- Tags on every stack (`--tags`), propagated: `app`, `env`, `owner`, `managed-by=ax-skills-cloud-deployment`, `deployment-record=<id>`.
- Secrets: `AWS::SecretsManager::Secret` with `GenerateSecretString` for values the platform may generate (database master password via `ManageMasterUserPassword: true` is preferred); secrets whose value the owner provides are created as shells and *set by the owner out of band* (`aws secretsmanager put-secret-value`); the ECS task definition references them in `Secrets[].ValueFrom`. No `NoEcho` parameters carrying real secrets.
- Stateful resources: `DeletionPolicy: Retain`, `UpdateReplacePolicy: Retain`, `DeletionProtection: true` (RDS), `EnableTerminationProtection` on the data stack, bucket `PublicAccessBlockConfiguration` all true, `BucketEncryption`, `VersioningConfiguration`.
- Conditions: `CreateVpc: !Equals [!Ref ExistingVpcId, ""]` and the like, so protected resources are consumed, never declared.
- Template body > 51,200 bytes must be uploaded to S3 (`--template-url`); keep layers under the limit when possible. Nested stacks only when a layer must be split further.
- Comment every non-obvious choice (why two NAT gateways, why the parameter group flag).

## 9. Validation and lint

```
cfn-lint deploy/aws/templates/*.yaml
aws cloudformation validate-template --template-body file://deploy/aws/templates/10-data.yaml
```
Report remaining warnings with their reason (for example W3005 on an intentional DependsOn).

## 10. Change preview

```
aws cloudformation create-change-set --stack-name <slug>-<env>-10-data --change-set-name <date>-<hash8> \
  --change-set-type CREATE|UPDATE --template-body file://... --parameters file://deploy/aws/parameters/<env>.json \
  --capabilities CAPABILITY_NAMED_IAM --tags file://deploy/aws/parameters/<env>.tags.json --include-nested-stacks
aws cloudformation wait change-set-create-complete --stack-name ... --change-set-name ...
aws cloudformation describe-change-set --stack-name ... --change-set-name ... > deploy/reports/<date>-<env>-10-data.changeset.json
```
`Changes[].ResourceChange.Replacement` of `True` or `Conditional` is a **Replace**; `Action: Remove` is a **Remove**. "The submitted information didn't contain changes" is the empty preview (idempotency check). The approved change set name goes into the G5 record; execution uses exactly that name.

## 11. Provisioning and status

```
aws cloudformation set-stack-policy --stack-name <data stack> --stack-policy-body file://deploy/aws/templates/stack-policies/10-data.json
aws cloudformation execute-change-set --stack-name ... --change-set-name ...
aws cloudformation wait stack-create-complete|stack-update-complete --stack-name ...
aws cloudformation describe-stack-events --stack-name ... --max-items 30      # on failure: find the first *_FAILED with its ResourceStatusReason
aws cloudformation update-termination-protection --enable-termination-protection --stack-name <data stack>
```
Expected durations: foundation 3–6 min (NAT ~2 min each); data 10–25 min (RDS Multi-AZ 15–20); application 5–10 min (ECS service steady state); edge 5–40 min (ACM DNS validation, CloudFront distribution ~10 min). States: `CREATE_COMPLETE`/`UPDATE_COMPLETE` success; `ROLLBACK_COMPLETE` after a failed *create* means the stack must be deleted before retrying (a change needing the user's yes); `UPDATE_ROLLBACK_COMPLETE` means the previous version is back; `UPDATE_ROLLBACK_FAILED` needs `continue-update-rollback`, usually with `--resources-to-skip`, and a conversation.

## 12. Rollback and recovery

- Failed update: CloudFormation rolls back automatically; confirm `UPDATE_ROLLBACK_COMPLETE`.
- Deliberate rollback: create a change set from the previous approved template/parameters (hashes in the previous deployment record), preview, G6, execute.
- Application rollback: previous image tag as a parameter change; ECS deployment circuit breaker with rollback on in the service definition.
- Data: `aws rds create-db-snapshot` before engine/class changes; restore creates a new instance (`restore-db-instance-from-db-snapshot` / `restore-db-instance-to-point-in-time`); switch the application by parameter, never by deleting the old instance in the same step.
- Drift: `aws cloudformation detect-stack-drift` + `describe-stack-resource-drifts` before any update; drifted resources are reported, and the user decides.

## 13. Resource inventory

```
aws cloudformation list-stack-resources --stack-name <stack>
aws resourcegroupstaggingapi get-resources --tag-filters Key=deployment-record,Values=<id>
```
Compare both lists; tag-only resources (created outside the stack) and stack-only resources (tag not propagated) are both reported.

## 14. Decommissioning

Reverse order: 30-edge, 20-application, 10-data, 00-foundation. Before 10-data: final `create-db-snapshot`, confirm S3 versioning and that `DeletionPolicy: Retain` is in place; the data stack's termination protection is removed only after the typed approval. `aws cloudformation delete-stack` then `wait stack-delete-complete`. Retained resources remain and are listed with their ids in the report; buckets must be emptied by the owner before they can be deleted. Afterwards, `get-resources` by record id shows what remains; anything not expected is an orphan to ask about.

## 15. Existing-resource protection mechanisms

Stack policies (deny `Update:Replace`/`Update:Delete` on data resources), termination protection, `DeletionPolicy`/`UpdateReplacePolicy: Retain`, RDS `DeletionProtection`, S3 Object Lock where legally needed, conditions that consume existing ids instead of creating. Importing an existing resource into a stack (`create-change-set --change-set-type IMPORT`) is a separate lifecycle operation with its own approval naming the resource.

## 16. Known limits and gotchas

- Fargate tasks in private subnets need either a NAT gateway or VPC endpoints for `ecr.api`, `ecr.dkr`, `s3` (gateway), `logs`, `secretsmanager`, otherwise image pulls hang and the service never stabilises.
- An ALB requires subnets in at least two AZs even in the cost tier.
- A CloudFront certificate must live in `us-east-1`; an ALB certificate in the ALB's region.
- `ManageMasterUserPassword` stores the master password in Secrets Manager; the application should use a dedicated database user whose password is a separate secret.
- Exports in use block updates that change them; prefer SSM parameters for values that may change.
- NAT gateway costs a fixed hourly rate plus per-GB; two of them for HA is a visible BOM line. Put it there.
- Service-linked roles (ECS, RDS, ElastiCache) are created on first use and may fail under restrictive SCPs.
- Price List API `location` strings differ from region codes; filter on `regionCode`.
- Account-level limits on Elastic IPs (5) are hit by two NAT gateways plus anything existing.
- Change sets on a stack in `REVIEW_IN_PROGRESS` (never executed) block further create change sets until deleted.
