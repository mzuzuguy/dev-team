import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { ApprovalManager } from "../src/approvals/approval.manager.js";
import { JsonPersistence } from "../src/persistence/json.persistence.js";
import { TaskManager } from "../src/tasks/task.manager.js";
import type { DevelopmentTask } from "../src/tasks/task.types.js";
import { WorkspaceTool } from "../src/tools/workspace.tool.js";
import { TerminalTool } from "../src/tools/terminal.tool.js";
import { loadRuntimeConfig, readRuntimeConfig } from "../src/config/runtime.js";
import { DashboardService } from "../src/dashboard/dashboard.service.js";
import { startWebDashboard } from "../src/dashboard/web-dashboard.js";
import { createPasswordHash, verifyPassword } from "../src/dashboard/session-auth.js";
import { addProjectPlanTasks } from "../src/projects/project-planner.js";

function task(id: string, dependsOn: string[] = []): DevelopmentTask {
  return {
    id,
    title: id,
    description: `${id} description`,
    priority: "medium",
    dependsOn,
    status: "pending",
  };
}

test("task readiness follows completed dependencies and rejects invalid graphs", () => {
  const manager = new TaskManager();
  manager.loadTasks([task("a"), task("b", ["a"])]);
  assert.deepEqual(manager.getReadyTasks().map(({ id }) => id), ["a"]);
  manager.updateStatus("a", "completed");
  assert.deepEqual(manager.getReadyTasks().map(({ id }) => id), ["b"]);

  assert.throws(() => manager.loadTasks([task("a", ["missing"])]), /unknown dependency/);
  assert.throws(() => manager.loadTasks([task("a", ["b"]), task("b", ["a"])]), /Circular/);
});

test("project plans get project-scoped task IDs and ownership", () => {
  const manager = new TaskManager();
  const project = {
    id: "project-a",
    name: "A",
    description: "Project A",
    requirements: [],
    techStack: [],
    status: "planning" as const,
    workspacePath: "./workspaces/a",
  };
  const created = addProjectPlanTasks(project, [
    { id: "TASK-1", title: "Foundation", description: "Set up", priority: "high", dependsOn: [] },
    { id: "TASK-2", title: "API", description: "Build API", priority: "medium", dependsOn: ["TASK-1"] },
  ], manager);
  assert.equal(created[0]?.projectId, "project-a");
  assert.equal(created[1]?.dependsOn[0], "project-a:TASK-1");
  assert.deepEqual(manager.getReadyTasks("project-b"), []);
  assert.deepEqual(manager.getReadyTasks("project-a").map(({ id }) => id), ["project-a:TASK-1"]);
});

test("approval requests only allow one terminal decision", () => {
  const manager = new ApprovalManager();
  manager.requestApproval({ id: "approval-1", action: "EXECUTE_TASK", description: "Run task" });
  manager.approve("approval-1");
  assert.equal(manager.getRequest("approval-1").status, "approved");
  assert.throws(() => manager.reject("approval-1"), /already been approved/);
});

test("JSON persistence round trips state and rejects malformed shapes", async (context) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "dev-team-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const file = path.join(directory, "state.json");
  const persistence = new JsonPersistence(file);
  const state = {
    projects: [],
    tasks: [task("a")],
    approvals: [{
      id: "approval-1",
      action: "EXECUTE_TASK",
      description: "Run task",
      status: "pending" as const,
      requestedAt: new Date("2025-01-01T00:00:00.000Z"),
    }],
  };
  await persistence.save(state);
  const loaded = await persistence.load();
  assert.equal(loaded.tasks[0]?.id, "a");
  assert.equal(loaded.approvals[0]?.requestedAt.toISOString(), "2025-01-01T00:00:00.000Z");

  await writeFile(file, JSON.stringify({ projects: [{}], tasks: [], approvals: [] }));
  await assert.rejects(persistence.load(), /Invalid persistence state/);
  assert.ok((await readFile(file, "utf8")).length > 0);
});

test("workspace operations stay inside the configured root and require approval", async (context) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "dev-team-workspace-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const root = path.join(directory, "workspace");
  await mkdir(root);
  const approvals = new ApprovalManager();
  const workspace = new WorkspaceTool(root, approvals);
  const request = workspace.requestApproval("WRITE_FILE", "hello.txt");
  approvals.approve(request.id);
  await workspace.writeFile("hello.txt", "safe", request.id);
  assert.equal(await readFile(path.join(root, "hello.txt"), "utf8"), "safe");
  await assert.rejects(workspace.readFile("hello.txt", request.id), /authorises WRITE_FILE/);
  assert.throws(() => workspace.requestApproval("WRITE_FILE", "../outside.txt"), /outside the workspace/);
});

test("terminal rejects arbitrary package and script execution", async (context) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "dev-team-terminal-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const approvals = new ApprovalManager();
  const terminal = new TerminalTool(directory, approvals);
  assert.throws(
    () => terminal.requestApproval("npm", ["install", "untrusted-package"]),
    /arguments are not allowed/,
  );
  assert.throws(() => terminal.requestApproval("node", ["-e", "process.exit()"]), /not allowed/);
});

test("runtime config validates defaults and blocks unsupported production mode", () => {
  const config = loadRuntimeConfig({ NODE_ENV: "test" });
  assert.equal(config.DEV_TEAM_STATE_PATH, ".dev-team/state.json");
  assert.equal(config.GOOGLE_MODEL, "gemini-3.5-flash-lite");
  assert.throws(
    () => loadRuntimeConfig({ NODE_ENV: "production" }),
    /Production mode is disabled/,
  );
  assert.throws(
    () => loadRuntimeConfig({ DEV_TEAM_STATE_PATH: " " }),
    /DEV_TEAM_STATE_PATH/,
  );
  assert.throws(
    () => readRuntimeConfig({ DEV_TEAM_PERSISTENCE: "postgres" }),
    /DATABASE_URL is required/,
  );
  assert.equal(
    readRuntimeConfig({ DEV_TEAM_PERSISTENCE: "postgres", DATABASE_URL: "postgresql://user:pass@localhost:5432/dev_team" }).DEV_TEAM_PERSISTENCE,
    "postgres",
  );
  assert.throws(
    () => readRuntimeConfig({ DASHBOARD_HOST: "0.0.0.0" }),
    /Remote dashboard binding requires/,
  );
  assert.throws(
    () => readRuntimeConfig({ DASHBOARD_HOST: "0.0.0.0", DASHBOARD_USERNAME: "admin", DASHBOARD_PASSWORD_HASH: `scrypt:${"a".repeat(32)}:${"b".repeat(128)}`, SESSION_SECRET: "x".repeat(32) }),
    /REDIS_URL is required/,
  );
});

test("dashboard password hashes verify without storing plaintext", async () => {
  const encoded = createPasswordHash("a-long-test-password");
  assert.match(encoded, /^scrypt:/);
  assert.equal(await verifyPassword("a-long-test-password", encoded), true);
  assert.equal(await verifyPassword("incorrect-password", encoded), false);
  assert.equal(await verifyPassword("a-long-test-password", "invalid"), false);
});

test("web dashboard refuses remote binding without authentication", async () => {
  assert.throws(
    () => startWebDashboard({ statePath: ".dev-team/test.json", host: "0.0.0.0" }),
    /without Redis-backed login authentication/,
  );
});

test("dashboard approval decisions persist and cancel rejected tasks", async (context) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "dev-team-dashboard-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const persistence = new JsonPersistence(path.join(directory, "state.json"));
  await persistence.save({
    projects: [],
    tasks: [{ ...task("task-1"), status: "awaiting_approval", approvalId: "approval-1" }],
    approvals: [{
      id: "approval-1",
      action: "EXECUTE_TASK",
      description: "Run task",
      status: "pending",
      requestedAt: new Date("2025-01-01T00:00:00.000Z"),
    }],
  });
  const service = new DashboardService(persistence);
  await service.decide("approval-1", "reject");
  const state = await persistence.load();
  assert.equal(state.approvals[0]?.status, "rejected");
  assert.equal(state.tasks[0]?.status, "cancelled");
  assert.match(state.tasks[0]?.activity?.at(-1)?.message ?? "", /rejected/);
});

test("dashboard project submission saves a planning brief in its own workspace", async (context) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "dev-team-project-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const queuedProjects: string[] = [];
  const service = new DashboardService(
    new JsonPersistence(path.join(directory, "state.json")),
    async (projectId) => { queuedProjects.push(projectId); },
  );
  const state = await service.createProject({
    name: "Supplier portal",
    description: "Manage suppliers and catalogues.",
    requirements: ["Search the catalogue"],
    techStack: ["React", "PostgreSQL"],
  });
  assert.equal(state.projects[0]?.status, "planning");
  assert.match(state.projects[0]?.workspacePath ?? "", /^\.\/workspaces\/supplier-portal-/);
  assert.deepEqual(queuedProjects, [state.projects[0]?.id]);
});

test("dashboard approval queues the owning project for its next task", async (context) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "dev-team-approval-queue-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const persistence = new JsonPersistence(path.join(directory, "state.json"));
  const projectId = "project-queue-test";
  await persistence.save({
    projects: [{
      id: projectId,
      name: "Queue test",
      description: "Project used to test approval dispatch.",
      requirements: [],
      techStack: [],
      status: "in_progress",
      workspacePath: "./workspaces/queue-test",
    }],
    tasks: [{ ...task("queue-task"), id: "queue-task", projectId, status: "awaiting_approval", approvalId: "queue-approval" }],
    approvals: [{
      id: "queue-approval",
      action: "EXECUTE_TASK",
      description: "Run the approved task.",
      status: "pending",
      requestedAt: new Date().toISOString(),
    }],
  });
  const queuedProjects: string[] = [];
  const service = new DashboardService(persistence, async (id) => { queuedProjects.push(id); });
  await service.decide("queue-approval", "approve");
  assert.deepEqual(queuedProjects, [projectId]);
});

test("web dashboard serves local state and rejects foreign origins", async (context) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "dev-team-dashboard-web-"));
  context.after(() => rm(directory, { recursive: true, force: true }));
  const dashboard = await startWebDashboard({ statePath: path.join(directory, "state.json"), port: 0 });
  context.after(() => dashboard.close());
  const baseUrl = `http://127.0.0.1:${dashboard.port}`;
  const page = await fetch(baseUrl);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /Project dashboard/);
  assert.match(html, /Agent activity/);
  assert.match(html, /Total tasks/);
  assert.match(html, /Awaiting approval/);
  assert.match(html, /Completed/);
  assert.match(html, /Dark mode/);
  assert.match(html, /dev-team-theme/);
  const scriptStart = html.indexOf("<script>") + "<script>".length;
  const scriptEnd = html.indexOf("</script>", scriptStart);
  const clientScript = html.slice(scriptStart, scriptEnd);
  assert.doesNotThrow(() => new Function(clientScript));
  const elements = new Map<string, { innerHTML: string; textContent: string; setAttribute: () => void; addEventListener: () => void }>();
  const fakeDocument = {
    documentElement: { dataset: {} as Record<string, string> },
    getElementById(id: string) {
      if (!elements.has(id)) elements.set(id, { innerHTML: "", textContent: "", setAttribute: () => {}, addEventListener: () => {} });
      return elements.get(id)!;
    },
    addEventListener() {},
  };
  const fakeFetch = async () => ({ ok: true, json: async () => ({ projects: [], tasks: [], approvals: [] }) });
  new Function("document", "matchMedia", "localStorage", "fetch", "setInterval", "FormData", clientScript)(
    fakeDocument,
    () => ({ matches: false }),
    { getItem: () => null, setItem: () => {} },
    fakeFetch,
    () => 0,
    class {},
  );
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal((elements.get("stats")?.innerHTML.match(/class="card"/g) ?? []).length, 8);
  assert.match(elements.get("agent-activity")?.innerHTML ?? "", /Agent updates appear here/);
  const blocked = await fetch(`${baseUrl}/api/state`, { headers: { origin: "https://attacker.example" } });
  assert.equal(blocked.status, 403);
  const wrongLocalPort = await fetch(`${baseUrl}/api/state`, { headers: { origin: "http://127.0.0.1:3000" } });
  assert.equal(wrongLocalPort.status, 403);
  const created = await fetch(`${baseUrl}/api/projects`, {
    method: "POST",
    headers: { origin: baseUrl, "content-type": "application/json" },
    body: JSON.stringify({
      name: "Dashboard project",
      description: "A project entered through the web dashboard.",
      requirements: ["Store project briefs"],
      techStack: ["TypeScript"],
    }),
  });
  assert.equal(created.status, 201);
  const payload = await created.json() as { state: { projects: Array<{ status: string; workspacePath: string }> } };
  assert.equal(payload.state.projects[0]?.status, "planning");
  assert.match(payload.state.projects[0]?.workspacePath ?? "", /^\.\/workspaces\/dashboard-project-/);
});
