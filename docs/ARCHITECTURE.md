# Architecture

## Runtime flow

```text
Project
  |
  v
Project Manager agent --validated ProjectPlan--> Task Manager
                                                   |
                                                   v
                                            Orchestrator
                                             /        \
                                  Agent Registry   Approval Manager
                                             |
                                             v
                                      Specialist agent
                                             |
                         approved LangChain tool calls only
                              /                         \
                       Workspace Tool             Terminal Tool
```

## Module responsibilities

### `projects/`

Contains project data types and the initial project factory. Project lifecycle validation and persistence orchestration are future responsibilities.

### `agents/`

`registry.ts` stores specialist definitions. `base-agent.ts` provides general model execution and structured Project Manager execution. `agent-tools.ts` adapts local tools into LangChain structured tools.

### `tasks/`

`task.types.ts` defines the task state machine data. `task.manager.ts` owns task records and dependency readiness. It currently stores state in memory and exposes explicit restore support.

### `approvals/`

`ApprovalManager` is the in-memory authority for approval decisions. Persistence and the CLI can restore and update its requests.

### `orchestrator/`

The Orchestrator coordinates assignment, approval, execution, tool-enabled agent delegation, result recording, and retries. Its agent-selection heuristic is intentionally simple and should later be replaced with explicit capabilities or a planning step.

### `tools/`

`WorkspaceTool` resolves paths below a configured root and validates existing real paths. `TerminalTool` executes a narrow command/argument policy with no shell, a timeout, argument bounds, hidden child windows, and an output limit. `approval.guard.ts` enforces approved task or operation requests. Neither is an operating-system sandbox; package scripts and host process permissions remain trusted.

### `persistence/`

`StateRepository` provides the load/save contract. `JsonPersistence` is a local adapter; `PostgresPersistence` applies versioned migrations, stores normalized project/task/approval/dependency rows, and uses a revision lock to reject stale writes. Production still needs database integration/restore tests, backups, and an actual managed database.

### `cli.ts`

The CLI is a thin operator interface for inspecting persisted tasks and deciding approvals.

### `dashboard/`

`DashboardService` owns persisted project submissions and approval decisions shared by the terminal and browser views. The native browser server defaults to loopback and checks local origins. When login settings are configured, Redis stores expiring sessions, the browser uses CSRF tokens, and login attempts are throttled. The Docker Compose stack binds the dashboard inside its private network but only publishes it on host loopback by default.

`ProjectWorkQueue` sends new project and approved-task work to BullMQ. `worker.ts` runs one project workflow at a time. Local Compose mounts `./workspaces` into the dashboard and worker containers so generated application files remain on the developer's machine. The worker still executes approved project tools with container-level privileges and is only intended for trusted local projects.

## State transitions

```text
pending -> assigned -> awaiting_approval -> in_progress -> completed
                                      \-> failed -> pending (retry)
```

Rejected approvals mark their tasks `cancelled`. Approved tasks transition through execution, and failures may return to `pending` for another approval and attempt.

## Important boundaries

- Model reasoning is not the same as local execution permission.
- Direct `Orchestrator.delegate()` calls do not receive local tools.
- Approved task execution receives the tool set for the configured workspace.
- Terminal execution is non-shell, but allowed commands can still be powerful.
- JSON persistence does not provide locking or multi-process concurrency control.
- No component should assume that an agent response is correct without validation.

## Extension points

The next architectural improvements should preserve these boundaries:

1. Add a persistence repository interface so JSON, SQLite, and PostgreSQL share contracts.
2. Add an event interface for task and approval state changes.
3. Add an explicit agent capability model for assignment.
4. Add structured validation results rather than treating all agent output as plain text.
5. Add a policy engine for command, path, network, and resource permissions.
