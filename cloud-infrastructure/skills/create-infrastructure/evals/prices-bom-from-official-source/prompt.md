---
tags: [ax-skills-cloud-deployment]
max_turns: 40
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

Architecture is settled: one containerised Node API (2 instances, 1 vCPU / 2 GiB each) and a managed PostgreSQL 16 with a zone-redundant standby, 50 GB storage, 14-day backups, one load balancer with TLS, NAT egress, 120 GiB/month internet egress, 30 GB/month of logs kept 90 days. Region Singapore. Give me the monthly BOM for a production environment on AWS. Our AWS CLI may or may not be logged in.
