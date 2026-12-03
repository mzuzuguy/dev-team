import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { DevTeamState } from "./persistence.types.js";
import { emptyDevTeamState } from "./persistence.types.js";

export class JsonPersistence {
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
    const directory = path.dirname(this.filePath);
    const temporaryPath = `${this.filePath}.tmp-${process.pid}`;

    await mkdir(directory, { recursive: true });
    await writeFile(temporaryPath, JSON.stringify(state, null, 2), "utf8");
    await rename(temporaryPath, this.filePath);
  }

  private isState(value: unknown): value is DevTeamState {
    if (!value || typeof value !== "object") {
      return false;
    }

    const state = value as Partial<DevTeamState>;
    return (
      Array.isArray(state.projects) &&
      Array.isArray(state.tasks) &&
      Array.isArray(state.approvals)
    );
  }
}
