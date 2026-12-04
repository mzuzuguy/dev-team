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

The Terminal Tool runs approved commands with `execFile`, without a shell, inside the configured workspace. It currently permits `git`, `node`, `npm`, `npx`, and `tsc`.

### Persistence and CLI

- `JsonPersistence` loads and saves projects, tasks, and approvals.
- Startup restores projects, tasks, and approvals; writes use a temporary file followed by rename to reduce partial-write risk.
- The CLI can inspect status, tasks, and approvals and can approve or reject persisted approval requests.
- The application accepts an optional state-file path as its first argument and uses `DEV_TEAM_WORKSPACE` to select the task workspace.

## What is not finished

### 1. Persistence reliability

The current JSON adapter has no schema versioning, locking, multi-process coordination, or backup recovery. Saving transitions improves restart recovery but does not provide database-grade durability or concurrency safety.

### 2. Automated tests

`npm test` is still a placeholder. Unit and integration tests are needed for:

- Dependency readiness and invalid dependency references.
- Approval transitions and retry behavior.
- Path traversal and symlink protection.
- Terminal command restrictions and timeouts.
- Persistence corruption, recovery, and atomic writes.
- Orchestrator failure handling.
- Agent tool-call loops.

### 3. Better agent assignment and shared context

Assignment currently uses a small keyword heuristic. Agents do not yet receive a formal project context object, previous task results, architecture decisions, or relevant completed-task outputs in a structured way.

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

The current tools are guarded, but they are not a full operating-system sandbox. Future work must address command argument policies, resource limits, network access, secret exposure, symlink races, workspace isolation, and audit logging.

### 7. Git integration

`git` is allowed by the terminal tool, but the system has no dedicated Git service for status, diffs, branches, commits, rollback, or reviewable change sets.

### 8. Observability and cost controls

There is basic console output but no structured logs, event history, token accounting, model cost tracking, metrics, or failure dashboard.

### 9. User interface and API

The CLI is the current human control surface. There is no HTTP API, authentication layer, web dashboard, live event stream, or multi-user permission model.

### 10. Production readiness

The project still needs configuration validation, database-backed persistence, migrations, concurrency control, queue management, graceful shutdown, backups, deployment documentation, and a security review.

## Recommended implementation order

### Milestone A: make the current foundation dependable

1. Add automated tests and a real `npm test` command.
2. Clean up the demonstration entry point into reusable application services.
3. Add structured events for task assignment, approval, execution, retry, and failure.

### Milestone B: complete the development loop

5. Add project context and task-result handoff between agents.
6. Add explicit test/build commands and structured command results.
7. Add testing and review agents.
8. Add acceptance criteria and a loop controller that stops only when they pass or the project is blocked.

### Milestone C: make local execution safer and reviewable

9. Strengthen workspace and terminal policies.
10. Add Git status, diff, branch, commit, and rollback services.
11. Add audit logs, cost tracking, and concurrency limits.

### Milestone D: expose and operate the system

12. Replace JSON persistence with SQLite or PostgreSQL behind the same repository interface.
13. Add an authenticated API.
14. Build the dashboard on top of that API.
15. Add deployment, backups, monitoring, and operational recovery.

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

The repository is not at that MVP yet. The biggest gaps are persistence integration, automated tests, structured validation, and recovery behavior.

## Later product vision

After the MVP is reliable, the system can grow into a general-purpose development team with specialist agents, review gates, a dashboard, persistent project memory, Git workflows, deployment options, and production monitoring. Those capabilities should be added after the local execution and approval boundaries are proven through tests.
