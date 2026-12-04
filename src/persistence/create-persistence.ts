import { readRuntimeConfig, type RuntimeConfig } from "../config/runtime.js";
import { JsonPersistence } from "./json.persistence.js";
import { PostgresPersistence } from "./postgres.persistence.js";
import type { StateRepository } from "./persistence.types.js";

export function createStateRepository(
  options: { statePath?: string; config?: RuntimeConfig } = {},
): StateRepository {
  const config = options.config ?? readRuntimeConfig();
  if (config.DEV_TEAM_PERSISTENCE === "postgres") {
    if (!config.DATABASE_URL) {
      throw new Error("DATABASE_URL is required when DEV_TEAM_PERSISTENCE=postgres.");
    }
    return new PostgresPersistence(config.DATABASE_URL);
  }
  return new JsonPersistence(options.statePath ?? config.DEV_TEAM_STATE_PATH);
}
