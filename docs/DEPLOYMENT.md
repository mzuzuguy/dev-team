# Recommended hosting target

## Recommendation

Use Google Cloud for the first hosted deployment, because the application already uses Google’s model API and the required managed services fit its components. Keep the control plane and task workers separate:

The repository also has a Vercel adapter for the authenticated dashboard/API. Vercel can serve the short-lived web control plane, but the project worker must run on a separate persistent worker service with Redis access. Vercel functions have a configured execution timeout and should enqueue work instead of running agent builds inline. See [Vercel deployment settings](https://vercel.com/docs/project-configuration/vercel-json) and [function duration limits](https://vercel.com/docs/functions/configuring-functions/duration).

For a Vercel dashboard deployment, the root `vercel.json` installs development dependencies for the TypeScript build, runs the Node build, routes `/` to a Node function, and configures the `/api` catch-all. Do not set `dist/` as Vercel's static Output Directory: it contains compiled server code, while the dashboard is served by the API function. Ensure Vercel's Root Directory is the repository root and clear any Output Directory override in Project Settings. Set these Vercel environment variables: `DEV_TEAM_PERSISTENCE=postgres`, `DATABASE_URL`, `REDIS_URL` (prefer TLS), `DASHBOARD_USERNAME`, `DASHBOARD_PASSWORD_HASH`, `SESSION_SECRET`, and `DASHBOARD_HOST=0.0.0.0`. The repository pins Node 22.x to avoid Vercel's automatic major-version upgrade. The Vercel function writes project jobs to Redis; it does not run the agent worker. The worker currently fails closed in `NODE_ENV=production`, so production task execution still requires the isolated worker milestone below.

Anyone can register at `/signup`. Member accounts see only their own projects, tasks, approvals, and workspace paths; the configured admin can see all accounts' projects. Vercel's API puts a short job on the configured Redis/BullMQ queue. Redis holds the queue; Vercel does not run the long-lived agent worker. A separate always-on worker service must consume that same queue. Production execution remains disabled until the worker runs tasks in an isolated boundary and the release gates in [PRODUCTION_PLAN.md](PRODUCTION_PLAN.md) pass. Do not bypass the production guard by setting `NODE_ENV=development` on a public worker.

| Component | Recommended service | Boundary |
| --- | --- | --- |
| Browser dashboard and authenticated API | Cloud Run service behind Identity-Aware Proxy or an OIDC-authenticated gateway | Public entry point; do not expose the worker API directly |
| Durable project/task/approval state | Cloud SQL for PostgreSQL, private IP, regional HA, automated backups and point-in-time recovery | Authoritative state store |
| Job queue | Memorystore for Redis Standard Tier with private networking | Queue and transient coordination only; PostgreSQL remains authoritative |
| Agent execution | GKE Autopilot with GKE Sandbox; use microVM sandboxing for untrusted project code where supported | One ephemeral worker per approved task, no host mounts, restricted egress and short-lived credentials |
| Images and secrets | Artifact Registry and Secret Manager | Immutable images and managed secret delivery |
| Logs, metrics, alerts | Cloud Logging, Cloud Monitoring, Error Reporting | Redacted, correlated operational telemetry |

Cloud Run Jobs can run finite tasks and provide container namespace isolation, but agent tasks may execute project-controlled commands. Use the GKE Sandbox worker boundary for that workload: Google documents gVisor and microVM sandbox options for isolating untrusted code. Do not treat the local `TerminalTool` or a normal web container as a substitute for the worker sandbox.

Choose the region based on user latency, data residency, and availability of the selected GKE Sandbox mode and managed services. Enable regional HA and point-in-time recovery for Cloud SQL only after the owner sets recovery objectives; HA has a material cost premium. Memorystore is private-networked and is not a durable source of truth.

## Deployment sequence

1. Agree on single-tenant operation for the first release, user identity provider, project access roles, data retention, and RPO/RTO.
2. Create separate development, staging, and production GCP projects with least-privilege service accounts, billing alerts, and audit logs.
3. Deploy PostgreSQL migrations and verify backup/restore in staging.
   - For an existing local deployment, configure a fresh PostgreSQL database and run `npm run cli -- migrate-json <state-file>` before changing the production service to PostgreSQL.
4. Deploy the authenticated API and dashboard to Cloud Run with restricted ingress, IAP/OIDC, Secret Manager, and private Cloud SQL connectivity.
5. Deploy a sandboxed GKE worker pool with denied-by-default egress and per-task resource quotas; run isolation tests before enabling project execution.
6. Add Redis-backed outbox dispatch, idempotency, cancellation, retry limits, and reconciliation from PostgreSQL.
7. Run security, load, backup-restore, and failure-injection checks; then release a limited single-tenant pilot with budgets and alerts.

## Not provisioned yet

No cloud project, account, DNS name, OIDC provider, database, queue, worker cluster, budget, or service credentials are configured in this repository. This document is a deployment recommendation and implementation sequence, not a deployed environment or cost estimate.
