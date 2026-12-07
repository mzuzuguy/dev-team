import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import type { DevTeamState, StateRepository } from "./persistence.types.js";
import { emptyDevTeamState } from "./persistence.types.js";

export class JsonPersistence implements StateRepository {
  private writeChain: Promise<void> = Promise.resolve();

  constructor(private readonly filePath: string) {}

  async load(): Promise<DevTeamState> {
    try {
      const raw = await readFile(this.filePath, "utf8");
      const parsed: unknown = JSON.parse(raw);

      if (!this.isState(parsed)) {
        throw new Error(`Invalid persistence state: ${this.filePath}`);
      }

      return {
        ...parsed,
        projects: parsed.projects.map((project) => ({ ...project })),
        tasks: parsed.tasks.map((task) => ({
          ...task,
          dependsOn: Array.isArray(task.dependsOn) ? [...task.dependsOn] : [],
          attempts: task.attempts ?? 0,
        })),
        approvals: parsed.approvals.map((approval) => ({
          ...approval,
          requestedAt: new Date(approval.requestedAt),
        })),
      };
    } catch (error: unknown) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") {
        return emptyDevTeamState();
      }

      throw error;
    }
  }

  async save(state: DevTeamState): Promise<void> {
    const operation = this.writeChain.then(async () => {
      const directory = path.dirname(this.filePath);
      const temporaryPath = `${this.filePath}.tmp-${process.pid}-${randomUUID()}`;

      await mkdir(directory, { recursive: true });

      try {
        await writeFile(temporaryPath, JSON.stringify(state, null, 2), "utf8");
        await rename(temporaryPath, this.filePath);
      } catch (error: unknown) {
        await unlink(temporaryPath).catch(() => undefined);
        throw error;
      }
    });
    this.writeChain = operation.catch(() => undefined);
    return operation;
  }

  private isState(value: unknown): value is DevTeamState {
    if (!value || typeof value !== "object") {
      return false;
    }

    const state = value as Partial<DevTeamState>;
    if (
      !Array.isArray(state.projects) ||
      !Array.isArray(state.tasks) ||
      !Array.isArray(state.approvals)
    ) {
      return false;
    }

    const isRecord = (item: unknown): item is Record<string, unknown> =>
      typeof item === "object" && item !== null && !Array.isArray(item);
    const isString = (item: unknown): item is string => typeof item === "string";
    const isOptionalString = (item: unknown): boolean => item === undefined || isString(item);

    return (
      state.projects.every((item) =>
        isRecord(item) && isString(item.id) && isString(item.name) &&
        (item.ownerId === undefined || isString(item.ownerId)) &&
        isString(item.description) && isString(item.workspacePath) &&
        Array.isArray(item.requirements) && item.requirements.every(isString) &&
        Array.isArray(item.techStack) && item.techStack.every(isString) &&
        ["planning", "in_progress", "completed"].includes(String(item.status)),
      ) &&
      state.tasks.every((item) =>
        isRecord(item) && isString(item.id) && isString(item.title) &&
        (item.projectId === undefined || isString(item.projectId)) &&
        isString(item.description) && isString(item.priority) &&
        ["high", "medium", "low"].includes(item.priority) &&
        Array.isArray(item.dependsOn) && item.dependsOn.every(isString) &&
        ["pending", "assigned", "in_progress", "awaiting_approval", "completed", "failed", "cancelled"].includes(String(item.status)) &&
        isOptionalString(item.assignedAgent) && isOptionalString(item.approvalId) &&
        isOptionalString(item.result) && isOptionalString(item.error) &&
        (item.activity === undefined || (
          Array.isArray(item.activity) && item.activity.every((entry) =>
            isRecord(entry) && isString(entry.at) && Number.isFinite(Date.parse(entry.at)) &&
            isString(entry.message) &&
            ["assigned", "awaiting_approval", "running", "tool", "completed", "failed", "cancelled", "retry"].includes(String(entry.stage)),
          )
        )) &&
        (item.attempts === undefined || (Number.isInteger(item.attempts) && Number(item.attempts) >= 0)),
      ) &&
      state.approvals.every((item) =>
        isRecord(item) && isString(item.id) && isString(item.action) &&
        isString(item.description) && ["pending", "approved", "rejected"].includes(String(item.status)) &&
        isString(item.requestedAt) && Number.isFinite(Date.parse(item.requestedAt)),
      )
    );
  }
}
