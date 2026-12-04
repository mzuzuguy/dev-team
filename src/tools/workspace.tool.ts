import { mkdir, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import path from "node:path";
import { ApprovalManager } from "../approvals/approval.manager.js";
import type { ApprovalRequest } from "../approvals/approval.manager.js";
import { requireApproval } from "./approval.guard.js";

export class WorkspaceTool {
  private readonly root: string;

  constructor(
    workspacePath: string,
    private readonly approvalManager: ApprovalManager,
  ) {
    this.root = path.resolve(workspacePath);
  }

  requestApproval(
    action: "READ_FILE" | "WRITE_FILE" | "CREATE_DIRECTORY" | "LIST_DIRECTORY",
    relativePath: string,
  ): ApprovalRequest {
    const target = this.resolvePath(relativePath);

    return this.approvalManager.requestApproval({
      id: `WORKSPACE-${action}-${relativePath}`,
      action,
      description: `${action} ${target}`,
    });
  }

  async readFile(relativePath: string, approvalId: string): Promise<string> {
    requireApproval(this.approvalManager, approvalId, "READ_FILE");
    const target = await this.resolveExistingPath(relativePath);
    return readFile(target, "utf8");
  }

  async writeFile(
    relativePath: string,
    content: string,
    approvalId: string,
  ): Promise<void> {
    requireApproval(this.approvalManager, approvalId, "WRITE_FILE");
    const target = this.resolvePath(relativePath);
    await this.assertParentInsideWorkspace(target);
    await this.assertExistingTargetInsideWorkspace(target);
    await writeFile(target, content, "utf8");
  }

  async createDirectory(
    relativePath: string,
    approvalId: string,
  ): Promise<void> {
    requireApproval(this.approvalManager, approvalId, "CREATE_DIRECTORY");
    const target = this.resolvePath(relativePath);
    await this.assertParentInsideWorkspace(target);
    await mkdir(target, { recursive: true });
  }

  async listDirectory(
    relativePath: string,
    approvalId: string,
  ): Promise<string[]> {
    requireApproval(this.approvalManager, approvalId, "LIST_DIRECTORY");
    const target = await this.resolveExistingPath(relativePath);
    return readdir(target);
  }

  private resolvePath(relativePath: string): string {
    if (
      path.isAbsolute(relativePath) ||
      path.win32.isAbsolute(relativePath) ||
      relativePath.includes("\0")
    ) {
      throw new Error(`Workspace path must be relative: ${relativePath}`);
    }
    const target = path.resolve(this.root, relativePath);
    const relative = path.relative(this.root, target);

    if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
      throw new Error(`Path is outside the workspace: ${relativePath}`);
    }

    return target;
  }

  private async resolveExistingPath(relativePath: string): Promise<string> {
    const target = this.resolvePath(relativePath);
    const existing = await realpath(target);
    const resolvedRoot = await realpath(this.root);
    const relative = path.relative(resolvedRoot, existing);

    if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
      throw new Error(`Path resolves outside the workspace: ${relativePath}`);
    }

    return existing;
  }

  private async assertParentInsideWorkspace(target: string): Promise<void> {
    const parent = await realpath(path.dirname(target));
    const resolvedRoot = await realpath(this.root);
    const relative = path.relative(resolvedRoot, parent);

    if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
      throw new Error(`Parent path resolves outside the workspace: ${target}`);
    }
  }

  private async assertExistingTargetInsideWorkspace(target: string): Promise<void> {
    try {
      await this.resolveExistingPath(path.relative(this.root, target));
    } catch (error: unknown) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") {
        return;
      }

      throw error;
    }
  }
}
