# Production readiness plan

## Current decision

The current application is a trusted, single-process development prototype. Production mode now fails closed until the security and durability boundaries below exist. Installing the packages or setting `NODE_ENV=production` does not make it safe to expose.

## Implementation status

- Implemented locally: repository interface, JSON adapter, initial PostgreSQL migration, optimistic revision checks, JSON-to-PostgreSQL migration command, and a GCP deployment recommendation in [DEPLOYMENT.md](DEPLOYMENT.md).
- Implemented local operations: configured dashboard admin login and public account registration using Redis sessions, owner-scoped dashboard access to projects/tasks/approvals, per-account workspace paths, a Redis/BullMQ project queue, a worker process, Docker Compose, and CI plus GHCR image publishing workflows. Fine-grained roles and worker/database isolation remain outstanding. See [LOCAL_DOCKER.md](LOCAL_DOCKER.md).
- Not yet production-validated: the PostgreSQL adapter has not been run against a live PostgreSQL instance; schema upgrade, concurrent writer, backup/restore, and failure recovery tests are outstanding.
- Still blocked: multi-user identity/authorization, isolated workers, transactional queue outbox/reconciliation, audit log, production deployment automation, and operational/security sign-off. The production Docker target serves the dashboard; project execution still fails closed when `NODE_ENV=production`. The Compose worker is a local trusted-project convenience, not a security boundary.

## Target architecture

```mermaid
flowchart LR
  Operator[Operator identity provider] --> API[Authenticated API]
  API --> Service[Project and approval service]
  Service --> DB[(PostgreSQL)]
  Service --> Queue[(Redis job queue)]
  Queue --> Worker[Ephemeral isolated worker]
  Worker --> Model[Model provider]
  Worker --> Workspace[Per-task disposable workspace]
  Service --> Audit[Append-only audit events]
  API --> Telemetry[Logs, metrics, traces]
  Worker --> Telemetry
```

The API owns identity, authorization, project state, approvals, and job dispatch. Workers receive one approved job, a short-lived workspace, narrowly scoped credentials, and explicit resource limits. Workers cannot access the database or other projects directly. PostgreSQL is authoritative; Redis is a recoverable queue and is not the source of truth. Audit events are durable records of approval and execution decisions.

## Ordered implementation tasks

### P0: define and enforce the security boundary

1. **Choose deployment and threat model.** Decide single-tenant versus multi-tenant, trusted versus untrusted project code, supported cloud/container runtime, data retention, and recovery objectives.
   - Acceptance: threat model and data-flow diagram reviewed by the service owner; tenant boundary and secret classes are explicit.
2. **Build isolated workers.** Run each task in an ephemeral non-root container or microVM with a read-only base image, per-task workspace, CPU/memory/PID/disk/time limits, denied-by-default network egress, no host mounts, and no ambient credentials.
   - Acceptance: integration tests prove escape attempts, process exhaustion, network access, and secret reads are denied; worker cleanup runs after success, failure, and timeout.
3. **Reduce tool authority.** Replace broad task approval with operation-scoped capabilities, expiry, project/task binding, replay protection, and audit records. Remove arbitrary package scripts from generic command execution; allow only policy-defined validation jobs.
   - Acceptance: a token approved for one task, path, and operation cannot authorize another; stale/replayed approvals fail.

### P1: durable state and identity

4. **Validate and complete PostgreSQL persistence.** The initial repository, migration, and optimistic revision check are implemented. Add persisted execution attempts and append-only audit events, integration/concurrency tests, migration upgrade tests, and restore verification.
   - Acceptance: parallel updates cannot lose approvals or task transitions; migrations upgrade an empty database and the prior supported schema; restore tests recover a consistent project graph.
5. **Complete authenticated API and authorization.** A configured admin account, public user registration, Redis-backed sessions, CSRF protection, login throttling, owner-scoped project/task/approval views, and per-account workspace paths are implemented. Add OIDC or managed identity, fine-grained project roles for read/edit/approve/reject/administer, database-side tenant protections, password reset/rotation, and authorization tests.
   - Acceptance: unauthenticated requests fail; authorization matrix tests cover every endpoint and cross-project access; secrets never appear in logs or responses.
6. **Use a durable queue safely.** Dispatch outbox-backed jobs to Redis/BullMQ with idempotency keys, bounded retries, leases, cancellation, and dead-letter handling. Reconcile queued/running state from PostgreSQL after restart.
   - Acceptance: duplicate deliveries execute at most once per attempt key; worker loss and Redis restart recover without losing task state.

### P2: quality, audit, and operations

7. **Finish the acceptance loop.** Persist validation commands and structured exit results; feed diagnostics to the responsible agent; require independent test and code review gates; stop on pass, retry limit, or explicit blocked status.
   - Acceptance: a task cannot be marked accepted if configured checks fail or review has blockers; every retry links to its prior diagnostic.
8. **Add Git change control.** Create isolated branches/worktrees, capture diffs, require review before merge, and implement rollback through recorded commits. Never expose arbitrary destructive Git commands to agents.
   - Acceptance: each task has a reviewable diff and rollback reference; concurrent tasks cannot overwrite one another's worktree.
9. **Add audit, observability, and cost controls.** Emit structured logs, metrics, and traces with correlation IDs; record who approved what and which worker/tool acted; track model usage and cost limits; redact secrets and project content by policy.
   - Acceptance: operators can trace one request through approval, queue, worker, tool calls, results, and cost without storing credentials or unapproved sensitive payloads.
10. **Operationalize deployment and recovery.** Add infrastructure-as-code, pinned images/dependencies, secret-manager integration, health/readiness checks, graceful shutdown, backup encryption, restore drills, alerting, incident runbooks, and rollback procedures.
    - Acceptance: a clean environment can be deployed reproducibly; restore objectives are demonstrated; failed deployments roll back; an on-call owner and escalation path exist.

### P3: release gate

11. **Independent security and reliability review.** Threat-model review, dependency and container scanning, penetration testing, load/failure testing, privacy review, and remediation of critical/high findings.
    - Acceptance: no unresolved critical/high findings; SLOs and capacity limits are documented; owners sign off on residual risks.

## Work that can proceed locally now

- Add and run unit/integration tests for persistence corruption, approval replay, dependency retries, path/symlink escape, terminal policy, and process timeouts.
- Define typed API/repository/event contracts before wiring infrastructure.
- Implement PostgreSQL migrations and repository integration tests using disposable local containers.
- Add reusable application services so CLI/API/worker share the same transition rules.
- Add structured validation results and review gates behind the current orchestrator.

## External inputs required before deployment

- Production environment and owner, deployment platform, DNS/TLS, and network policy.
- OIDC issuer and role/tenant mapping.
- PostgreSQL and Redis provisioning, backup retention, encryption, and recovery objectives.
- Container/microVM runtime and image registry with restricted worker egress.
- Model-provider credentials, budgets, retention policy, and secret rotation owner.
- SLOs, expected concurrency, data retention/privacy rules, and incident/on-call ownership.

Until P0–P3 exit criteria are met, keep production mode disabled and do not expose the local application to untrusted users or projects.
