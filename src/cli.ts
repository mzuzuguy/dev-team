import { ApprovalManager } from "./approvals/approval.manager.js";
import { JsonPersistence } from "./persistence/json.persistence.js";

const defaultStatePath = ".dev-team/state.json";

function printHelp(): void {
  console.log(`
dev-team CLI

Usage:
  npm run cli -- status [state-file]
  npm run cli -- approvals [state-file]
  npm run cli -- tasks [state-file]
  npm run cli -- approve <approval-id> [state-file]
  npm run cli -- reject <approval-id> [state-file]
`);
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

  if (command === "status") {
    const state = await new JsonPersistence(statePath(args, 1)).load();
    console.log(`Projects: ${state.projects.length}`);
    console.log(`Tasks: ${state.tasks.length}`);
    console.log(`Approvals: ${state.approvals.length}`);
    return;
  }

  if (command === "approvals") {
    const state = await new JsonPersistence(statePath(args, 1)).load();
    console.table(state.approvals);
    return;
  }

  if (command === "tasks") {
    const state = await new JsonPersistence(statePath(args, 1)).load();
    console.table(state.tasks);
    return;
  }

  if (command === "approve" || command === "reject") {
    const approvalId = args[1];

    if (!approvalId) {
      throw new Error(`Missing approval ID for ${command}.`);
    }

    const persistence = new JsonPersistence(statePath(args, 2));
    const state = await persistence.load();
    const approvalManager = new ApprovalManager();
    approvalManager.loadRequests(state.approvals);

    if (command === "approve") {
      approvalManager.approve(approvalId);
    } else {
      approvalManager.reject(approvalId);
    }

    await persistence.save({
      ...state,
      tasks:
        command === "reject"
          ? state.tasks.map((task) =>
              task.approvalId === approvalId
                ? { ...task, status: "cancelled" as const }
                : task,
            )
          : state.tasks,
      approvals: approvalManager.getAllRequests(),
    });
    console.log(`${command}d: ${approvalId}`);
    return;
  }

  throw new Error(`Unknown command: ${command}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
