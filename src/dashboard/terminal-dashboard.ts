import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import type { DevTeamState } from "../persistence/persistence.types.js";
import type { ApprovalDecision, DashboardService } from "./dashboard.service.js";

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
    for (const project of state.projects) console.log(`  ${project.name} [${project.status}] — ${project.description}`);
    console.log();
  }

  console.log("TASKS");
  if (!state.tasks.length) console.log("  No tasks saved.");
  for (const task of state.tasks) {
    console.log(`  ${task.status.padEnd(18)} ${task.id}  ${task.title}${task.assignedAgent ? `  @${task.assignedAgent}` : ""}`);
  }

  console.log("\nPENDING APPROVALS");
  if (!pending.length) console.log("  Nothing needs approval.");
  for (const approval of pending) console.log(`  ${approval.id}\n    ${approval.action}: ${approval.description}`);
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
