import "dotenv/config";
import { readRuntimeConfig } from "./config/runtime.js";
import { runAgentCycle } from "./index.js";
import { createProjectWorkWorker } from "./queue/project-work.queue.js";

const config = readRuntimeConfig();
if (!config.REDIS_URL) throw new Error("REDIS_URL is required to run the project worker.");

const worker = createProjectWorkWorker(config.REDIS_URL, (projectId) => runAgentCycle(projectId));
console.log("Project worker is listening for Redis jobs.");

let shuttingDown = false;
const shutdown = async () => {
  if (shuttingDown) return;
  shuttingDown = true;
  await worker.close();
  process.exitCode = 0;
};
process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
