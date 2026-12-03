import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { ApprovalManager } from "../approvals/approval.manager.js";
import type { ApprovalRequest } from "../approvals/approval.manager.js";
import { requireApproval } from "./approval.guard.js";

const execFileAsync = promisify(execFile);

export interface CommandResult {
  stdout: string;
  stderr: string;
}

export class TerminalTool {
  private readonly allowedCommands = new Set([
    "git",
    "node",
    "npm",
    "npx",
    "tsc",
  ]);

  constructor(
    private readonly workspacePath: string,
    private readonly approvalManager: ApprovalManager,
  ) {}

  requestApproval(command: string, args: string[] = []): ApprovalRequest {
    const executable = this.getExecutable(command);
    const displayCommand = [executable, ...args].join(" ");

    return this.approvalManager.requestApproval({
      id: `TERMINAL-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      action: "RUN_COMMAND",
      description: `Run in ${path.resolve(this.workspacePath)}: ${displayCommand}`,
    });
  }

  async run(
    command: string,
    args: string[],
    approvalId: string,
  ): Promise<CommandResult> {
    requireApproval(this.approvalManager, approvalId, "RUN_COMMAND");
    const executable = this.getExecutable(command);
    const result = await execFileAsync(executable, args, {
      cwd: path.resolve(this.workspacePath),
      shell: false,
      timeout: 120_000,
      maxBuffer: 10 * 1024 * 1024,
    });

    return {
      stdout: result.stdout,
      stderr: result.stderr,
    };
  }

  private getExecutable(command: string): string {
    const executable = path.basename(command);

    if (!this.allowedCommands.has(executable)) {
      throw new Error(`Command is not allowed: ${command}`);
    }

    return executable;
  }
}
