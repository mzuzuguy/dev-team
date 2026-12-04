import "dotenv/config";
import { readRuntimeConfig } from "../config/runtime.js";
import { createStateRepository } from "../persistence/create-persistence.js";
import { ProjectWorkQueue } from "../queue/project-work.queue.js";
import { DashboardService } from "./dashboard.service.js";
import { runTerminalDashboard } from "./terminal-dashboard.js";
import { startWebDashboard } from "./web-dashboard.js";

function parseOptions(args: string[]): { mode: "terminal" | "web"; statePath: string; port: number; host?: string } {
  const config = readRuntimeConfig();
  let mode: "terminal" | "web" = "terminal";
  let statePath = config.DEV_TEAM_STATE_PATH;
  let port = config.DASHBOARD_PORT;
  let host = config.DASHBOARD_HOST;
  for (const arg of args) {
    if (arg === "--terminal") mode = "terminal";
    else if (arg === "--web") mode = "web";
    else if (arg.startsWith("--state=")) statePath = arg.slice("--state=".length);
    else if (arg.startsWith("--host=")) host = arg.slice("--host=".length);
    else if (arg.startsWith("--port=")) {
      port = Number(arg.slice("--port=".length));
      if (!Number.isInteger(port) || port < 0 || port > 65535) {
        throw new Error("Port must be an integer between 0 and 65535.");
      }
    } else if (arg === "--help" || arg === "-h") {
      console.log("Usage: dev-team-dashboard [--terminal|--web] [--state=FILE] [--host=HOST] [--port=PORT]");
      process.exit(0);
    } else {
      throw new Error(`Unknown dashboard option: ${arg}`);
    }
  }
  return { mode, statePath, port, host };
}

async function main(): Promise<void> {
  const options = parseOptions(process.argv.slice(2));
  const config = readRuntimeConfig();
  const persistence = createStateRepository({ statePath: options.statePath });
  const service = new DashboardService(persistence);

  if (options.mode === "terminal") {
    try {
      await runTerminalDashboard(service);
    } finally {
      await persistence.close?.();
    }
    return;
  }

  const auth = config.DASHBOARD_USERNAME && config.DASHBOARD_PASSWORD_HASH && config.SESSION_SECRET && config.REDIS_URL
    ? {
        username: config.DASHBOARD_USERNAME,
        passwordHash: config.DASHBOARD_PASSWORD_HASH,
        sessionSecret: config.SESSION_SECRET,
        redisUrl: config.REDIS_URL,
        secureCookies: config.NODE_ENV === "production",
      }
    : undefined;
  const workQueue = config.REDIS_URL ? new ProjectWorkQueue(config.REDIS_URL) : undefined;
  let dashboard: Awaited<ReturnType<typeof startWebDashboard>>;
  try {
    dashboard = await startWebDashboard({
      statePath: options.statePath,
      port: options.port,
      host: options.host,
      repository: persistence,
      auth,
      enqueueProject: workQueue ? (projectId) => workQueue.enqueueProject(projectId) : undefined,
    });
  } catch (error: unknown) {
    await workQueue?.close();
    await persistence.close?.();
    throw error;
  }
  console.log(`Dashboard: http://${options.host === "::" ? "[::]" : options.host}:${dashboard.port}`);
  console.log(`State: ${options.statePath}`);
  const shutdown = async () => {
    await dashboard.close();
    await workQueue?.close();
    await persistence.close?.();
    process.exitCode = 0;
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
