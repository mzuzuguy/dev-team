import type { DevelopmentTask, TaskActivityStage, TaskStatus } from "./task.types.js";

export class TaskManager {
  private tasks: Map<string, DevelopmentTask> = new Map();

  addTask(task: DevelopmentTask): void {
    if (this.tasks.has(task.id)) {
      throw new Error(`Task already exists: ${task.id}`);
    }

    this.tasks.set(task.id, {
      ...task,
      dependsOn: [...task.dependsOn],
      activity: task.activity ? task.activity.map((entry) => ({ ...entry })) : [],
      attempts: task.attempts ?? 0,
    });
  }

  loadTasks(tasks: DevelopmentTask[]): void {
    this.tasks.clear();

    for (const task of tasks) {
      this.addTask(task);
    }

    this.validateDependencies();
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
    this.recordActivity(taskId, "failed", "Agent execution failed.");
  }

  recordActivity(taskId: string, stage: TaskActivityStage, message: string): void {
    const task = this.getTask(taskId);
    const activity = task.activity ?? (task.activity = []);
    activity.push({ at: new Date().toISOString(), stage, message: message.slice(0, 300) });
    if (activity.length > 100) activity.splice(0, activity.length - 100);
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
    this.recordActivity(taskId, "retry", `Retry queued (attempt ${(task.attempts ?? 0) + 1}).`);
  }

  assignTask(taskId: string, agentId: string): void {
    const task = this.getTask(taskId);

    task.assignedAgent = agentId;
    task.status = "assigned";
    this.recordActivity(taskId, "assigned", `Assigned to ${agentId}.`);
  }

  getReadyTasks(projectId?: string): DevelopmentTask[] {
    return this.getAllTasks().filter((task) => {
      if (projectId && task.projectId !== projectId) {
        return false;
      }
      if (task.status !== "pending") {
        return false;
      }

      return task.dependsOn.every((dependencyId) => {
        const dependency = this.tasks.get(dependencyId);
        return dependency?.status === "completed";
      });
    });
  }

  validateDependencies(): void {
    for (const task of this.tasks.values()) {
      for (const dependencyId of task.dependsOn) {
        if (!this.tasks.has(dependencyId)) {
          throw new Error(`Task ${task.id} references unknown dependency: ${dependencyId}`);
        }
      }
    }

    const visiting = new Set<string>();
    const visited = new Set<string>();

    const visit = (taskId: string): void => {
      if (visiting.has(taskId)) {
        throw new Error(`Circular task dependency detected at: ${taskId}`);
      }
      if (visited.has(taskId)) {
        return;
      }

      visiting.add(taskId);
      for (const dependencyId of this.tasks.get(taskId)?.dependsOn ?? []) {
        visit(dependencyId);
      }
      visiting.delete(taskId);
      visited.add(taskId);
    };

    for (const taskId of this.tasks.keys()) {
      visit(taskId);
    }
  }
}
