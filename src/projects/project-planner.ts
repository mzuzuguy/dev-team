import type { ProjectPlan } from "../agents/base-agent.js";
import { TaskManager } from "../tasks/task.manager.js";
import type { DevelopmentTask } from "../tasks/task.types.js";
import type { Project } from "./project.types.js";

export function addProjectPlanTasks(
  project: Project,
  proposedTasks: ProjectPlan["proposedTasks"],
  taskManager: TaskManager,
): DevelopmentTask[] {
  const ids = new Map<string, string>();
  for (const proposed of proposedTasks) {
    if (ids.has(proposed.id)) {
      throw new Error(`Project plan contains duplicate task ID: ${proposed.id}`);
    }
    ids.set(proposed.id, `${project.id}:${proposed.id}`);
  }

  const tasks = proposedTasks.map((proposed): DevelopmentTask => ({
    ...proposed,
    id: ids.get(proposed.id)!,
    projectId: project.id,
    dependsOn: proposed.dependsOn.map((dependencyId) => {
      const mappedId = ids.get(dependencyId);
      if (!mappedId) {
        throw new Error(
          `Project plan task ${proposed.id} references unknown dependency: ${dependencyId}`,
        );
      }
      return mappedId;
    }),
    status: "pending",
  }));

  const validator = new TaskManager();
  validator.loadTasks(tasks);
  for (const task of tasks) taskManager.addTask(task);
  taskManager.validateDependencies();
  return tasks;
}
