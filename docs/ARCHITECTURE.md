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

`WorkspaceTool` resolves paths below a configured root and validates existing real paths. `TerminalTool` executes a small allowlist of binaries with no shell, a timeout, and an output limit. `approval.guard.ts` enforces approved task or operation requests.

### `persistence/`

`JsonPersistence` is a local durable adapter for the current state model. It is an adapter, not yet the application’s source of truth: startup restoration and automatic saves still need to be connected.

### `cli.ts`

The CLI is a thin operator interface over persisted state. It is intentionally not a replacement for the future API or dashboard.

## State transitions

```text
pending -> assigned -> awaiting_approval -> in_progress -> completed
                                      \-> failed -> pending (retry)
```

Rejected approvals currently leave the task in `awaiting_approval`; a future state transition should explicitly mark the task rejected or cancelled. This is one of the items that should be covered by the next test pass.

## Important boundaries

- Model reasoning is not the same as local execution permission.
- Direct `Orchestrator.delegate()` calls do not receive local tools.
- Approved task execution receives the tool set for the configured workspace.
- Terminal execution is non-shell, but allowed commands can still be powerful.
- JSON persistence does not yet provide locking or multi-process concurrency control.
- No component should assume that an agent response is correct without validation.

## Extension points

The next architectural improvements should preserve these boundaries:

1. Add a persistence repository interface so JSON, SQLite, and PostgreSQL share contracts.
2. Add an event interface for task and approval state changes.
3. Add an explicit agent capability model for assignment.
4. Add structured validation results rather than treating all agent output as plain text.
5. Add a policy engine for command, path, network, and resource permissions.
