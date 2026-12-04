import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import type { DevTeamState } from "../persistence/persistence.types.js";
import type { ApprovalDecision, DashboardService } from "./dashboard.service.js";

function safeTerminalText(value: string, limit = 240): string {
  return value.replace(/[\u0000-\u001f\u007f-\u009f\u001b]/g, " ").slice(0, limit);
}

function render(state: DevTeamState): void {
  const pending = state.approvals.filter((approval) => approval.status === "pending");
  const counts = state.tasks.reduce<Record<string, number>>((result, task) => {
    result[task.status] = (result[task.status] ?? 0) + 1;
    return result;
  }, {});

  if (stdout.isTTY) stdout.write("\x1Bc");
  console.log("DEV TEAM DASHBOARD\n");
  console.log(`Projects ${state.projects.length}  Tasks ${state.tasks.length}  Completed ${counts.completed ?? 0}  Failed ${counts.failed ?? 0}  Awaiting approval ${pending.length}\n`);

  if (state.projects.length) {
    console.log("PROJECTS");
    for (const project of state.projects.slice(0, 50)) console.log(`  ${safeTerminalText(project.name)} [${project.status}] - ${safeTerminalText(project.description)}`);
    console.log();
  }

  console.log("TASKS");
  if (!state.tasks.length) console.log("  No tasks saved.");
  for (const task of state.tasks.slice(0, 100)) {
    console.log(`  ${task.status.padEnd(18)} ${safeTerminalText(task.id, 100)}  ${safeTerminalText(task.title)}${task.assignedAgent ? `  @${safeTerminalText(task.assignedAgent, 80)}` : ""}`);
  }
  if (state.tasks.length > 100) console.log(`  ... ${state.tasks.length - 100} more tasks`);

  console.log("\nPENDING APPROVALS");
  if (!pending.length) console.log("  Nothing needs approval.");
  for (const approval of pending.slice(0, 50)) console.log(`  ${safeTerminalText(approval.id, 100)}\n    ${safeTerminalText(approval.action, 80)}: ${safeTerminalText(approval.description)}`);
  if (pending.length > 50) console.log(`  ... ${pending.length - 50} more approvals`);
  console.log("\nCommands: approve <id> | reject <id> | refresh | quit");
}

export async function runTerminalDashboard(service: DashboardService): Promise<void> {
  const state = await service.getSnapshot();
  if (!stdin.isTTY || !stdout.isTTY) {
    render(state);
    return;
  }

  const readline = createInterface({ input: stdin, output: stdout });
  try {
    let current = state;
    while (true) {
      render(current);
      const input = (await readline.question("\n> ")).trim();
      const [command, ...parts] = input.split(/\s+/);
      if (command === "quit" || command === "q" || command === "exit") return;
      if (command === "refresh" || command === "r" || !command) {
        current = await service.getSnapshot();
        continue;
      }
      if ((command === "approve" || command === "reject") && parts.length === 1) {
        current = await service.decide(parts[0]!, command as ApprovalDecision);
        console.log(`Approval ${command}d.`);
        continue;
      }
      console.log("Use: approve <id>, reject <id>, refresh, or quit.");
      await readline.question("Press Enter to continue.");
      current = await service.getSnapshot();
    }
  } finally {
    readline.close();
  }
}
