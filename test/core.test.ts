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
