import { Queue, Worker, type Job, type WorkerOptions } from "bullmq";
import { randomUUID } from "node:crypto";
import { Redis } from "ioredis";
import { redisConnectionOptions } from "../config/redis-connection.js";

export const PROJECT_WORK_QUEUE = "dev-team-project-work";
export interface ProjectWork { projectId: string }

export class ProjectWorkQueue {
  private readonly connection: Redis;
  private readonly queue: Queue<ProjectWork>;

  constructor(redisUrl: string) {
    this.connection = new Redis(redisUrl, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      ...redisConnectionOptions(redisUrl),
    });
    this.queue = new Queue<ProjectWork>(PROJECT_WORK_QUEUE, { connection: this.connection });
  }

  async enqueueProject(projectId: string): Promise<void> {
    await this.queue.add("build-project", { projectId }, {
      jobId: `project-${projectId}-${randomUUID()}`,
      attempts: 3,
      backoff: { type: "exponential", delay: 5000 },
      removeOnComplete: { count: 100 },
      removeOnFail: { count: 500 },
    });
  }

  async close(): Promise<void> {
    await this.queue.close();
    await this.connection.quit();
  }
}

export function createProjectWorkWorker(
  redisUrl: string,
  processProject: (projectId: string) => Promise<unknown>,
  options: Partial<WorkerOptions> = {},
): Worker<ProjectWork> {
  const connection = new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    ...redisConnectionOptions(redisUrl),
  });
  const worker = new Worker<ProjectWork>(
    PROJECT_WORK_QUEUE,
    async (job: Job<ProjectWork>) => processProject(job.data.projectId),
    { connection, concurrency: 1, ...options },
  );
  worker.on("failed", (job, error) => console.error(`Project job ${job?.id ?? "unknown"} failed:`, error.message));
  worker.on("error", (error) => console.error("Project worker error:", error.message));
  return worker;
}
