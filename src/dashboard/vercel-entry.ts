import { readRuntimeConfig } from "../config/runtime.js";
import { createStateRepository } from "../persistence/create-persistence.js";
import { ProjectWorkQueue } from "../queue/project-work.queue.js";
import { createDashboardRequestHandler } from "./web-dashboard.js";

let requestHandler: ReturnType<typeof createDashboardRequestHandler> | undefined;

export function getVercelDashboardHandler(): ReturnType<typeof createDashboardRequestHandler> {
  if (requestHandler) return requestHandler;
  const config = readRuntimeConfig();
  if (config.DEV_TEAM_PERSISTENCE !== "postgres") {
    throw new Error("Vercel deployments require DEV_TEAM_PERSISTENCE=postgres and DATABASE_URL.");
  }
  if (!config.REDIS_URL || !config.DASHBOARD_USERNAME || !config.DASHBOARD_PASSWORD_HASH || !config.SESSION_SECRET) {
    throw new Error("Vercel deployments require REDIS_URL and all dashboard login settings.");
  }

  const repository = createStateRepository({ config });
  const workQueue = new ProjectWorkQueue(config.REDIS_URL);
  requestHandler = createDashboardRequestHandler({
    statePath: config.DEV_TEAM_STATE_PATH,
    repository,
    remoteBinding: true,
    auth: {
      redisUrl: config.REDIS_URL,
      username: config.DASHBOARD_USERNAME,
      passwordHash: config.DASHBOARD_PASSWORD_HASH,
      sessionSecret: config.SESSION_SECRET,
      secureCookies: true,
    },
    enqueueProject: (projectId) => workQueue.enqueueProject(projectId),
  });
  return requestHandler;
}
