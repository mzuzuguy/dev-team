import type { DevelopmentTask, TaskStatus } from "./task.types.js";

export class TaskManager {
  private tasks: Map<string, DevelopmentTask> = new Map();

  addTask(task: DevelopmentTask): void {
    if (this.tasks.has(task.id)) {
      throw new Error(`Task already exists: ${task.id}`);
    }

    this.tasks.set(task.id, {
      ...task,
      attempts: task.attempts ?? 0,
    });
  }

  loadTasks(tasks: DevelopmentTask[]): void {
    this.tasks.clear();

    for (const task of tasks) {
      this.addTask(task);
    }
  }

  getTask(taskId: string): DevelopmentTask {
    const task = this.tasks.get(taskId);

    if (!task) {
      throw new Error(`Task not found: ${taskId}`);
    }

    return task;
  }

  getAllTasks(): DevelopmentTask[] {
    return Array.from(this.tasks.values());
  }

  updateStatus(taskId: string, status: TaskStatus): void {
    const task = this.getTask(taskId);

    task.status = status;
  }

  recordResult(taskId: string, result: string): void {
    const task = this.getTask(taskId);

    task.result = result;
    task.error = undefined;
  }

  recordFailure(taskId: string, error: unknown): void {
    const task = this.getTask(taskId);

    task.error = error instanceof Error ? error.message : String(error);
  }

  incrementAttempts(taskId: string): void {
    const task = this.getTask(taskId);

    task.attempts = (task.attempts ?? 0) + 1;
  }

  retryTask(taskId: string): void {
    const task = this.getTask(taskId);

    if (task.status !== "failed") {
      throw new Error(`Only failed tasks can be retried: ${taskId}`);
    }

    task.status = "pending";
    task.error = undefined;
    task.approvalId = undefined;
  }

  assignTask(taskId: string, agentId: string): void {
    const task = this.getTask(taskId);

    task.assignedAgent = agentId;
    task.status = "assigned";
  }

  getReadyTasks(): DevelopmentTask[] {
  return this.getAllTasks().filter((task) => {
    // Only consider tasks that are still pending.
    if (task.status !== "pending") {
      return false;
    }

    // Every dependency must be completed.
    return task.dependsOn.every((dependencyId) => {
      const dependency = this.getTask(dependencyId);

      return dependency.status === "completed";
    });
  });
}
}
