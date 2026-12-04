import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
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
    "npm",
    "tsc",
  ]);

  constructor(
    private readonly workspacePath: string,
    private readonly approvalManager: ApprovalManager,
  ) {}

  requestApproval(command: string, args: string[] = []): ApprovalRequest {
    const executable = this.getExecutable(command);
    this.validateArguments(executable, args);
    this.validateLimits(args);
    const displayCommand = [executable, ...args].join(" ");

    return this.approvalManager.requestApproval({
      id: `TERMINAL-${randomUUID()}`,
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
    this.validateArguments(executable, args);
    this.validateLimits(args);
    const result = await execFileAsync(executable, args, {
      cwd: path.resolve(this.workspacePath),
      shell: false,
      timeout: 120_000,
      maxBuffer: 10 * 1024 * 1024,
      windowsHide: true,
    });

    return {
      stdout: result.stdout,
      stderr: result.stderr,
    };
  }

  private getExecutable(command: string): string {
    if (path.basename(command) !== command || path.win32.basename(command) !== command) {
      throw new Error(`Command must be an allowed executable name: ${command}`);
    }
    const executable = command.replace(/\.exe$/i, "").toLowerCase();

    if (!this.allowedCommands.has(executable)) {
      throw new Error(`Command is not allowed: ${command}`);
    }

    return executable;
  }

  private validateLimits(args: string[]): void {
    if (args.length > 32 || args.some((arg) => arg.length > 4096)) {
      throw new Error("Command arguments exceed the configured limits.");
    }
  }

  private validateArguments(command: string, args: string[]): void {
    const allowed =
      (command === "npm" && args.length === 2 && args[0] === "run" &&
        ["test", "typecheck", "build"].includes(args[1] ?? "")) ||
      (command === "tsc" && args.length === 1 && args[0] === "--noEmit") ||
      (command === "git" &&
        ((args.length === 1 && ["status", "diff"].includes(args[0] ?? "")) ||
          (args.length === 2 && args[0] === "status" &&
            ["--short", "--branch", "--porcelain=v1"].includes(args[1] ?? "")) ||
          (args.length === 3 && args[0] === "log" && args[1] === "--oneline" && /^-[1-9][0-9]?$/.test(args[2] ?? ""))));

    if (!allowed) {
      throw new Error(`Command arguments are not allowed for ${command}.`);
    }
  }
}
