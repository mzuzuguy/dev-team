import { JsonPersistence } from "../persistence/json.persistence.js";
import { DashboardService } from "./dashboard.service.js";
import { runTerminalDashboard } from "./terminal-dashboard.js";
import { startWebDashboard } from "./web-dashboard.js";

function parseOptions(args: string[]): { mode: "terminal" | "web"; statePath: string; port: number } {
  let mode: "terminal" | "web" = "terminal";
  let statePath = process.env.DEV_TEAM_STATE_PATH ?? ".dev-team/state.json";
  let port = 4173;
  for (const arg of args) {
    if (arg === "--terminal") mode = "terminal";
    else if (arg === "--web") mode = "web";
    else if (arg.startsWith("--state=")) statePath = arg.slice("--state=".length);
    else if (arg.startsWith("--port=")) {
      port = Number(arg.slice("--port=".length));
      if (!Number.isInteger(port) || port < 0 || port > 65535) {
        throw new Error("Port must be an integer between 0 and 65535.");
      }
    } else if (arg === "--help" || arg === "-h") {
      console.log("Usage: dev-team-dashboard [--terminal|--web] [--state=FILE] [--port=PORT]");
      process.exit(0);
    } else {
      throw new Error(`Unknown dashboard option: ${arg}`);
    }
  }
  return { mode, statePath, port };
}

async function main(): Promise<void> {
  const options = parseOptions(process.argv.slice(2));
  const persistence = new JsonPersistence(options.statePath);
  const service = new DashboardService(persistence);

  if (options.mode === "terminal") {
    await runTerminalDashboard(service);
    return;
  }

  const dashboard = await startWebDashboard({ statePath: options.statePath, port: options.port });
  console.log(`Dashboard: http://127.0.0.1:${dashboard.port}`);
  console.log(`State: ${options.statePath}`);
  const shutdown = async () => {
    await dashboard.close();
    process.exitCode = 0;
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
