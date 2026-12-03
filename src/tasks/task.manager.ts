import type { DevelopmentTask, TaskStatus } from "./task.types.js";

export class TaskManager {
  private tasks: Map<string, DevelopmentTask> = new Map();

  addTask(task: DevelopmentTask): void {
    if (this.tasks.has(task.id)) {
      throw new Error(`Task already exists: ${task.id}`);
    }

    this.tasks.set(task.id, task);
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

