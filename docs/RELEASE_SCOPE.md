# Proposed first production release scope

**Status: proposal; not approved or provisioned.** These defaults are intended to make a single-tenant pilot small enough to operate while keeping project execution disabled until the worker isolation and recovery gates pass.

| Decision | Proposed first release |
| --- | --- |
| Hosting | Google Cloud, in a region selected for data residency and service availability. Cloud Run for the control plane, Cloud SQL PostgreSQL, Memorystore Redis, and an isolated GKE Sandbox worker pool. |
| Tenancy | Single-tenant pilot. Do not accept unrelated customer organizations until tenant-aware authorization and isolation have been independently reviewed. |
| Identity | Google Workspace users authenticated through IAP/OIDC. Map an explicit allowlist of operator identities to project-level roles. The current local single-password login is not the production identity layer. |
| Data retention | 30 days for operational logs and queue history. Project source, prompts, task results, and database records remain until an operator deletes the project; deletion and backup expiry behavior must be implemented and verified before launch. |
| Recovery | Proposed database recovery point objective (RPO) of 24 hours and recovery time objective (RTO) of 8 hours, backed by encrypted daily backups and a restore drill. Confirm whether these targets meet the service owner's needs. |
| Operating owner | **TBD.** A named primary and backup operator, on-call path, and billing owner are required before deployment. |
| Pilot limits | One organization, manually approved work, bounded task retries and model spend, no public signup, no production credentials passed to agents, and no unrestricted network egress from workers. |

## Release gates

Production execution stays disabled until all of these are complete:

1. The service owner approves the scope above and names operational owners.
2. A task worker is disposable and isolated, with resource quotas, denied-by-default egress, no host mounts, and short-lived task-scoped credentials. Isolation tests cover filesystem, process, network, and secret access.
3. Identity and project-role authorization are enforced on every read and mutation endpoint and covered by cross-project access tests.
4. PostgreSQL migration, concurrent-write, failure-recovery, encrypted-backup, and restore tests pass against a supported live database version.
5. PostgreSQL-backed job dispatch is idempotent and reconciles pending/running work after Redis or worker restart.
6. Validation and independent review results are durable, and failed checks cannot be accepted as complete.
7. Audit events, redacted telemetry, budget alerts, deployment rollback, runbooks, and restore drills are operational.
8. Cloud resources, DNS/TLS, network policy, secrets, budgets, and alerts are provisioned in separate staging and production projects.
9. An independent security/reliability review has no open critical or high findings.

## Items requiring owner input

- Approve or replace the proposed region, identity provider, retention policy, RPO/RTO, and pilot limits.
- Name the operating and billing owners and provide the on-call route.
- Confirm the Google Cloud organization/project in which staging and production may be provisioned.
- Define data residency, model-provider retention, and whether deletion must purge backups immediately or at normal backup expiry.

Until these are answered and the release gates are met, this document is a planning baseline only; it does not authorize cloud provisioning or enable production task execution.
