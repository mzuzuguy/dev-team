# dev-team project status

This document is for understanding what has been created, what works today, and what still needs to be built. It deliberately separates implemented code from the future product vision.

## Current position

The project has moved beyond a collection of standalone experiments. It now has a basic coordination pipeline:

```text
project definition
  -> Project Manager plan
  -> task records with dependencies
  -> specialist assignment
  -> approval request
  -> approved agent execution
  -> workspace/terminal tools
  -> result or failure
  -> retry or next dependency
```

The CLI application now restores persisted projects, tasks, and approvals, and saves state as approvals are prepared and task executions transition. The system still requires human approval through the CLI and is not an unattended or production-ready development system.

See [docs/PRODUCTION_PLAN.md](docs/PRODUCTION_PLAN.md) for the target architecture, ordered production work items, acceptance criteria, and external deployment inputs. `NODE_ENV=production` currently fails closed because the required production boundaries are not implemented.
See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the proposed GCP service mapping and deployment sequence; nothing is provisioned yet.
See [docs/RELEASE_SCOPE.md](docs/RELEASE_SCOPE.md) for a proposed single-tenant pilot scope and the owner decisions still required before provisioning.

## What has been created

### Project foundation

- `Project` describes the project ID, name, description, requirements, technology stack, status, and workspace path.
- `createProject` checks required text fields and collection fields, then copies the project arrays.

### Agents

- `AgentDefinition` describes an agent's identity, role, description, and instructions.
- `AgentRegistry` supports registration, lookup, and listing.
- `runAgent` sends system and user messages to the configured Google model.
- Project Manager output is extracted as JSON and validated using Zod.
- Tool-enabled agent runs can execute a bounded number of LangChain tool-call rounds.

### Orchestration

- Direct delegation by agent ID is available.
- Ready tasks are assigned using a basic keyword match between task text and agent metadata.
- Approved tasks run sequentially.
- Task execution records results, errors, status, and attempt count.
- Failed tasks can be returned to `pending` for another approval and attempt.
- `runDevelopmentCycle` coordinates preparation, execution, and retry rounds.
- Orchestration can persist state after approval preparation, task start, task completion or failure, and retry. Rejected approvals cancel their waiting tasks.

### Tasks

Tasks include title, description, priority, dependencies, assigned agent, approval ID, status, result, error, and attempts.
They also retain a bounded activity history that the dashboards can display while the state refreshes.

The Task Manager supports:

- Add and retrieve tasks.
- Restore tasks from persistence.
- Assign tasks.
- Update status.
- Determine which pending tasks have completed dependencies.
- Record results and failures.
- Retry failed tasks.

### Approvals

Approval requests include an ID, action, description, status, and request timestamp.

The Approval Manager supports:

- Create requests.
- Retrieve one request or all requests.
- Approve and reject pending requests.
- Restore requests from persistence.

### Local tools

The Workspace Tool provides approved operations for reading files, writing files, listing directories, and creating directories. It rejects path traversal and checks symlink resolution.

The Terminal Tool runs approved commands with `execFile`, without a shell, with a timeout and output limit. It limits calls to selected `git` inspection operations, `npm run test|typecheck|build`, and `tsc --noEmit`.

### Persistence and CLI

- `JsonPersistence` loads and saves projects, tasks, and approvals.
- Startup restores projects, tasks, and approvals; writes use a temporary file followed by rename to reduce partial-write risk.
- The CLI can inspect status, tasks, and approvals and can approve or reject persisted approval requests.
- The application accepts an optional state-file path as its first argument and uses `DEV_TEAM_WORKSPACE` to select the task workspace.

### Dashboard

- A browser dashboard serves project, task, and approval state from the selected repository. It defaults to loopback; configured login uses Redis sessions and CSRF protection. An operator can create seven-day, single-use invitation codes for account registration. Registered accounts currently share access to every project and approval; project-level authorization is still missing.
- A terminal dashboard displays the same state and supports approve/reject/refresh commands.
- Both interfaces share the dashboard service so approval transitions have the same persistence behavior.
- Both interfaces can save project briefs; `npm run dev` plans saved projects and tags generated tasks to each project and workspace.

## What is not finished

### 1. Persistence reliability

The PostgreSQL repository contract, initial migration, revision-based conflict detection, and `migrate-json` CLI command are implemented. JSON remains the local default and is single-process only. The PostgreSQL adapter has passed typecheck/build but has not been exercised against a live database; integration/concurrency/restore tests, backups, and a provisioned database remain production blockers.

### 2. Automated tests

`npm test` now runs native Node tests through `tsx`. Coverage remains incomplete; expand it to include:

- Dependency readiness and invalid dependency references.
- Approval transitions and retry behavior.
- Path traversal and symlink protection.
- Terminal command restrictions and timeouts.
- Persistence corruption, recovery, and atomic writes.
- Orchestrator failure handling.
- Agent tool-call loops.

### 3. Better agent assignment and shared context

Assignment still uses a keyword heuristic, now informed by optional agent capabilities. Agents receive project details and direct dependency results, but architecture decisions and a general shared-memory model remain unimplemented.

### 4. Complete development and validation loop

The system can ask an agent to run commands, but it does not yet have a dedicated workflow that:

1. Generates or modifies code.
2. Runs the project's test and build commands.
3. Captures structured diagnostics.
4. Sends failures to the responsible agent.
5. Requests review.
6. Repeats until acceptance criteria are met.

### 5. Review and quality agents

Backend and frontend definitions are demonstrated, but testing, code review, security review, and release agents have not yet been formalized.

### 6. Security hardening

The terminal argument policy, time/output limits, and workspace path checks reduce risk, but these tools are not an operating-system sandbox. Network isolation, secret protection, symlink race protection, per-project process isolation, and audit logging remain required.

### 7. Git integration

`git` is allowed by the terminal tool, but the system has no dedicated Git service for status, diffs, branches, commits, rollback, or reviewable change sets.

### 8. Observability and cost controls

There is basic console output but no structured logs, event history, token accounting, model cost tracking, metrics, or failure dashboard.

### 9. User interface and API

Browser and terminal dashboards are available. The browser has a configured admin login, invite-only Redis-backed account registration, and a Redis-backed project queue. Project-level roles and live event streaming are not implemented; invited accounts currently share access to all projects.

### 10. Production readiness

The project is not production-ready. PostgreSQL persistence, Redis-backed dashboard sessions with an admin account and invite-only registration, a BullMQ project queue, Docker Compose, and CI/container-publish workflows now exist. Remaining blockers include live database integration/concurrency/restore tests, project-level authorization, isolated task workers, durable queue reconciliation, backups, monitoring, production infrastructure deployment, and independent security review. Keep the local Docker stack loopback-bound and use it only with trusted projects.

## Recommended implementation order

### Milestone A: make the current foundation dependable

Completed in the current code: startup restoration and transition saves, dependency graph validation, project field validation, a native test command with baseline coverage, and project/dependency-result context handoff. Remaining work is greater test coverage, reusable application-service separation, structured event history, and stronger persistence guarantees.

### Milestone B: complete the development loop

1. Add durable test/build result records and a controller that retries with diagnostics.
2. Formalize test, review, security-review, and release agents and gate acceptance on their results.
3. Add acceptance criteria and a loop controller that stops only when they pass or the project is blocked.

### Milestone C: make local execution safer and reviewable

1. Add an isolated worker/container boundary with network, secret, CPU, memory, and filesystem controls; current path checks and terminal argument rules do not close symlink races or isolate processes.
2. Add Git review and mutation services with explicit approval and rollback semantics.
3. Add durable audit logs, cost tracking, and concurrency limits.

### Milestone D: expose and operate the system

1. Add a repository interface and versioned database migrations with cross-process transactions and backups.
2. Add an authenticated API, identity/authorization model, and operator interface.
3. Add deployment automation, monitoring, restore drills, graceful shutdown, and independent security review.

## Definition of the first useful MVP

The first meaningful MVP should be able to:

- Accept a project description.
- Produce and validate a task plan.
- Persist that plan.
- Assign dependency-ready tasks.
- Request and record human approval.
- Let an agent read and modify only the selected workspace.
- Run approved tests/build commands.
- Capture failures and retry within a limit.
- Show task progress through the CLI.
- Resume the project after a restart.

The repository has a local approval-gated MVP foundation, but it is not production-ready. The JSON state file and host-process tools are suitable only for a trusted single-process development setup. Production use requires the isolation, identity, persistence, operations, and review work above.

## Later product vision

After the MVP is reliable, the system can grow into a general-purpose development team with specialist agents, review gates, a dashboard, persistent project memory, Git workflows, deployment options, and production monitoring. Those capabilities should be added after the local execution and approval boundaries are proven through tests.
