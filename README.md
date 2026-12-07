# dev-team

`dev-team` is an experimental autonomous software-development team written in TypeScript. Its long-term purpose is to accept a software idea, analyse it, break it into dependency-aware tasks, assign those tasks to specialist agents, request approval for important operations, modify a local workspace, run validation commands, and repeat until the project meets its acceptance criteria.

The repository contains a local approval-gated development workflow and baseline tests. It is not a production autonomous software factory: process isolation, durable multi-process storage, identity, operational recovery, review gates, and deployment controls remain unfinished.

## Current capabilities

- Project and project-plan data types.
- Project Manager execution with Zod-validated structured output.
- Agent registry for specialist definitions.
- Orchestrator delegation and basic automatic task assignment.
- Dependency-aware task readiness checks.
- Approval requests with pending, approved, and rejected states.
- Approval-gated task execution with retry and failure tracking.
- Per-task activity history for assignment, approval, execution, tool use, results, and retries.
- LangChain tool calls for approved task executions.
- Workspace-scoped file operations.
- Non-shell terminal execution with an executable allowlist.
- JSON persistence primitives for projects, tasks, and approvals.
- A PostgreSQL state repository with versioned migrations and revision checks to reject cross-process lost updates.
- Redis-backed login sessions and a BullMQ project-work queue.
- Public dashboard account registration. Anyone can sign up at `/signup`; member accounts see only their own projects, tasks, approvals, and per-account workspaces. The configured admin account can see all accounts' data.
- Docker Compose for a local dashboard, worker, PostgreSQL database, and Redis.
- CI verification and GitHub Container Registry publishing workflows.
- A small CLI for inspecting and changing persisted approval state.
- A browser dashboard with optional Redis-backed login and an interactive terminal dashboard for project progress and approval decisions.

See [PROJECT_STATUS.md](PROJECT_STATUS.md) for the honest implementation status and remaining work. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the component relationships.
See [docs/PRODUCTION_PLAN.md](docs/PRODUCTION_PLAN.md) for the production target architecture and sequenced release criteria.
The first-release scope proposal is in [docs/RELEASE_SCOPE.md](docs/RELEASE_SCOPE.md); its owner-specific choices are not yet approved.
See [docs/LOCAL_DOCKER.md](docs/LOCAL_DOCKER.md) to run the complete local stack and work with generated apps in the host `workspaces/` folder.
For Vercel dashboard deployment settings and required environment variables, see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the recommended hosting topology and rollout sequence.
See [docs/EXTERNAL_WORKER.md](docs/EXTERNAL_WORKER.md) for the GKE Sandbox worker architecture and its deployment prerequisites.

## Requirements

- Node.js 20 or newer is recommended.
- npm.
- A Google Generative AI API key for agent execution.

The current model adapter uses `@langchain/google` and reads the following environment variables:

```env
GOOGLE_API_KEY=your-api-key
GOOGLE_MODEL=gemini-3.5-flash-lite
```

`GOOGLE_MODEL` is optional; the shown value is the current default in `src/config/model.ts`.

Create a local `.env` file with those values before running the AI-backed application. Do not commit `.env` or API keys.

The local JSON store is the default. To exercise the PostgreSQL adapter, set `DEV_TEAM_PERSISTENCE=postgres` and `DATABASE_URL` in `.env`; the adapter applies its versioned schema migration on first use. Copy or migrate existing JSON state before switching stores.

After configuring the database, migrate a local state file into an empty PostgreSQL store with `npm run cli -- migrate-json ./.dev-team/state.json`. The command refuses to overwrite non-empty database state.

## Installation

```bash
npm install
```

Check the TypeScript project:

```bash
npm run typecheck
```

Build compiled JavaScript into `dist/`:

```bash
npm run build
```

## Running the current demonstration

The application entry point in `src/index.ts`:

1. Creates a sample project.
2. Registers backend and frontend specialists.
3. Restores or initializes tasks and approvals from `.dev-team/state.json`.
4. Asks the Project Manager for a plan when no project state exists.
5. Prepares dependency-ready tasks for approval, executes approved tasks, and persists transitions.

Run it in development mode with:

```bash
npm run dev
```

Or after building:

```bash
npm start
```

The cycle stops at pending approvals. Approve or reject them with the CLI, then rerun the application to continue from the saved state. Pass a state-file path as the first argument to `npm run dev -- ./state.json`.

## CLI

The CLI operates on the JSON state format used by `JsonPersistence`. By default it reads `.dev-team/state.json`; a different state file can be supplied as the final argument.

Show help:

```bash
npm run cli -- --help
```

Inspect state:

```bash
npm run cli -- status
npm run cli -- tasks
npm run cli -- approvals
```

Approve or reject a request:

```bash
npm run cli -- approve APPROVAL_ID
npm run cli -- reject APPROVAL_ID
```

Use another state file:

```bash
npm run cli -- approvals ./path/to/state.json
```

## Dashboard

Run the terminal dashboard against the default state file:

```bash
npm run dashboard
```

The terminal view lists projects, tasks, and pending approvals. Enter `new project` and answer the prompts to give the agents a project brief. Enter `approve <approval-id>`, `reject <approval-id>`, `refresh`, or `quit` for other actions.

Run the browser dashboard locally:

```bash
npm run dashboard:web
```

Open the printed `127.0.0.1` URL. Use **Start project** to enter a name, brief, requirements, technology stack, and optional workspace. With Redis and a worker online, project planning is queued automatically; the worker is a service that runs continuously, not a command users start per project. Planned tasks still require human approval before agents execute them. Without a worker, the project brief is saved but not processed. Generated project files are written in the configured workspace. The native dashboard stays on loopback; for the complete local Docker stack, including login and host workspace mounts, follow [docs/LOCAL_DOCKER.md](docs/LOCAL_DOCKER.md).

For an authenticated dashboard, configure the admin account and Redis session store. Anyone can register with a username and password at `/signup`. Members are scoped to projects they create; the configured admin can see all projects. The worker still needs a separate, isolated deployment before production task execution can be enabled.

The package also declares `dev-team` as a compiled binary after `npm run build`, although the local development command above is the most direct way to use the CLI in this repository.

## Architecture overview

The main runtime components are:

| Component | Responsibility |
| --- | --- |
| `Project` | Describes the software project, requirements, stack, status, and workspace. |
| `runProjectManager` | Asks an LLM to analyse the project and validates its plan. |
| `AgentRegistry` | Stores specialist agent definitions. |
| `TaskManager` | Stores tasks, dependencies, statuses, results, errors, and attempts. |
| `ApprovalManager` | Stores approval requests and decisions. |
| `Orchestrator` | Assigns tasks, requests approval, delegates work, and runs retries. |
| `WorkspaceTool` | Reads and writes only inside a configured workspace. |
| `TerminalTool` | Runs approved commands without shell interpretation. |
| `runAgent` | Executes an agent and handles LangChain tool calls. |
| `JsonPersistence` | Loads and atomically saves a JSON state document. |
| `cli.ts` | Provides basic human control over persisted state. |
| `dashboard/` | Serves the local browser dashboard and terminal dashboard over the same approval/state service. |

More detail is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Approval model

Tasks transition through states such as `pending`, `assigned`, `awaiting_approval`, `in_progress`, `completed`, and `failed`.

The intended flow is:

```text
pending task
  -> assigned to an agent
  -> approval request created
  -> human approves or rejects
  -> approved task executes
  -> completed or failed
  -> failed task may be retried with a fresh approval
```

Approved task executions receive workspace and terminal tools. Tool calls include the task approval ID, and the tools still enforce the approval status. The current approval guard treats an approved `EXECUTE_TASK` request as authorization for the tools used during that task. This policy will become more granular as the permission model matures.

## Workspace and terminal safety

Workspace paths are resolved relative to the configured project workspace. The workspace tool rejects path traversal and checks existing paths and parent directories for symlink escapes.

Terminal commands use `child_process.execFile` with `shell: false`, a two-minute timeout, argument bounds, and a ten-megabyte output limit. The current command policy permits:

```text
git status, git diff, bounded git log --oneline
npm run test|typecheck|build
tsc --noEmit
```

Each command requires task approval and argument validation. This is still not an operating-system sandbox: package scripts themselves can run arbitrary project code, and an agent process can access anything available to the host process. Use an isolated, disposable worker with restricted network and credentials before running untrusted projects.

## Development commands

```bash
npm run typecheck   # TypeScript validation without emitting files
npm run build       # Compile src/ to dist/
npm run dev         # Run the demonstration entry point with tsx watch
npm run cli -- ...  # Run the local control CLI
npm test            # Run baseline unit tests
```

## Repository conventions

- Source files use ESM imports with `.js` suffixes because the project uses NodeNext module resolution.
- TypeScript source lives under `src/`.
- Generated JavaScript and declarations belong in `dist/` and should not be edited manually.
- Secrets belong in local environment files and must not be committed.
- New filesystem or terminal capabilities must remain workspace-scoped and approval-gated.
- New manager state should have a persistence representation before it becomes part of the long-running workflow.

## License and project status

The package currently has an ISC license field but no separate license document. This is an early-stage internal project and should be treated as experimental software until security, testing, persistence, and recovery work is complete.
