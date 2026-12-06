import "dotenv/config";
import { createStateRepository } from "./persistence/create-persistence.js";
import { JsonPersistence } from "./persistence/json.persistence.js";
import { readRuntimeConfig } from "./config/runtime.js";
import { TaskManager } from "./tasks/task.manager.js";
import { DashboardService } from "./dashboard/dashboard.service.js";
import { createPasswordHash, SessionAuth } from "./dashboard/session-auth.js";
import { emitKeypressEvents } from "node:readline";

const defaultStatePath = process.env.DEV_TEAM_STATE_PATH ?? ".dev-team/state.json";

function printHelp(): void {
  console.log(`
dev-team CLI

Usage:
  npm run cli -- status [state-file]
  npm run cli -- approvals [state-file]
  npm run cli -- tasks [state-file]
  npm run cli -- approve <approval-id> [state-file]
  npm run cli -- reject <approval-id> [state-file]
  npm run cli -- migrate-json <source-state-file>
  npm run cli -- auth-hash
  npm run cli -- auth-invite
`);
}

async function readHiddenPassword(): Promise<string> {
  if (!process.stdin.isTTY || !process.stdin.setRawMode) {
    let value = "";
    for await (const chunk of process.stdin) value += chunk.toString();
    return value.trimEnd();
  }
  emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdout.write("Password (input hidden): ");
  return new Promise((resolve, reject) => {
    let password = "";
    const finish = (error?: Error) => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.removeListener("keypress", onKeypress);
      process.stdout.write("\n");
      error ? reject(error) : resolve(password);
    };
    const onKeypress = (character: string, key: { name?: string; ctrl?: boolean }) => {
      if (key.ctrl && key.name === "c") return finish(new Error("Password entry cancelled."));
      if (key.name === "return" || key.name === "enter") return finish();
      if (key.name === "backspace") {
        password = password.slice(0, -1);
        return;
      }
      if (!key.ctrl && character && character >= " ") password += character;
    };
    process.stdin.on("keypress", onKeypress);
  });
}

function statePath(args: string[], index: number): string {
  return args[index] ?? defaultStatePath;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const command = args[0];

  if (!command || command === "help" || command === "--help") {
    printHelp();
    return;
  }

  if (command === "auth-hash") {
    const password = await readHiddenPassword();
    if (password.length < 12 || password.length > 256) throw new Error("Use a password between 12 and 256 characters.");
    console.log(createPasswordHash(password));
    return;
  }

  if (command === "auth-invite") {
    const redisUrl = process.env.REDIS_URL;
    const username = process.env.DASHBOARD_USERNAME;
    const passwordHash = process.env.DASHBOARD_PASSWORD_HASH;
    const sessionSecret = process.env.SESSION_SECRET;
    if (!redisUrl || !username || !passwordHash || !sessionSecret) {
      throw new Error("auth-invite requires REDIS_URL, DASHBOARD_USERNAME, DASHBOARD_PASSWORD_HASH, and SESSION_SECRET in the environment.");
    }
    const auth = new SessionAuth(redisUrl, username, passwordHash, sessionSecret);
    try {
      console.log(await auth.createInvite());
    } finally {
      await auth.close();
    }
    return;
  }

  if (command === "status") {
    const repository = createStateRepository({ statePath: statePath(args, 1) });
    try {
      const state = await repository.load();
      console.log(`Projects: ${state.projects.length}`);
      console.log(`Tasks: ${state.tasks.length}`);
      console.log(`Approvals: ${state.approvals.length}`);
    } finally {
      await repository.close?.();
    }
    return;
  }

  if (command === "approvals") {
    const repository = createStateRepository({ statePath: statePath(args, 1) });
    try {
      const state = await repository.load();
      console.table(state.approvals);
    } finally {
      await repository.close?.();
    }
    return;
  }

  if (command === "tasks") {
    const repository = createStateRepository({ statePath: statePath(args, 1) });
    try {
      const state = await repository.load();
      console.table(state.tasks);
    } finally {
      await repository.close?.();
    }
    return;
  }

  if (command === "approve" || command === "reject") {
    const approvalId = args[1];

    if (!approvalId) {
      throw new Error(`Missing approval ID for ${command}.`);
    }

    const repository = createStateRepository({ statePath: statePath(args, 2) });
    try {
      const service = new DashboardService(repository);
      await service.decide(approvalId, command);
    } finally {
      await repository.close?.();
    }
    console.log(`${command}d: ${approvalId}`);
    return;
  }

  if (command === "migrate-json") {
    const sourcePath = args[1];
    if (!sourcePath) throw new Error("Missing source JSON state file.");
    const config = readRuntimeConfig();
    if (config.DEV_TEAM_PERSISTENCE !== "postgres") {
      throw new Error("Set DEV_TEAM_PERSISTENCE=postgres and DATABASE_URL before migrating state.");
    }

    const source = await new JsonPersistence(sourcePath).load();
    if (source.tasks.some((task) => !task.projectId)) {
      if (source.projects.length !== 1) {
        throw new Error("Legacy tasks without project ownership can only be migrated when exactly one project exists.");
      }
      source.tasks = source.tasks.map((task) => ({ ...task, projectId: task.projectId ?? source.projects[0]!.id }));
    }
    const taskManager = new TaskManager();
    taskManager.loadTasks(source.tasks);

    const repository = createStateRepository({ config });
    try {
      const existing = await repository.load();
      if (existing.projects.length || existing.tasks.length || existing.approvals.length) {
        throw new Error("Target PostgreSQL store is not empty; refusing to overwrite it.");
      }
      await repository.save(source);
      console.log(`Migrated ${source.projects.length} projects, ${source.tasks.length} tasks, and ${source.approvals.length} approvals.`);
    } finally {
      await repository.close?.();
    }
    return;
  }

  throw new Error(`Unknown command: ${command}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
