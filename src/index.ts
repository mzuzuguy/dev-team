import { mkdir } from "node:fs/promises";
import { runProjectManager } from "./agents/base-agent.js";
import { createProject } from "./projects/project.manager.js";
import { addProjectPlanTasks } from "./projects/project-planner.js";
import type { Project } from "./projects/project.types.js";
import { AgentRegistry } from "./agents/registry.js";
import { Orchestrator } from "./orchestrator/orchestrator.js";
import { TaskManager } from "./tasks/task.manager.js";
import { ApprovalManager } from "./approvals/approval.manager.js";
import { createStateRepository } from "./persistence/create-persistence.js";
import { loadRuntimeConfig } from "./config/runtime.js";
import { pathToFileURL } from "node:url";

export async function runAgentCycle(projectId?: string): Promise<void> {
  const config = loadRuntimeConfig();
  const statePath = process.argv[2] ?? config.DEV_TEAM_STATE_PATH;
  const persistence = createStateRepository({ statePath, config });
  try {
  const state = await persistence.load();

  const sampleProject: Project = createProject({
    id: "project-001",
    name: "Panorama General Suppliers",
    description: "A business management and product catalog application.",
    requirements: [
      "Manage construction materials",
      "Manage farm equipment",
      "Manage electrical supplies",
    ],
    techStack: ["React", "TypeScript", "NestJS", "PostgreSQL"],
    status: "planning",
    workspacePath: config.DEV_TEAM_WORKSPACE,
  });
  const projects = state.projects.length ? state.projects : [sampleProject];
  const selectedProjects = projectId ? projects.filter((project) => project.id === projectId) : projects;
  if (projectId && selectedProjects.length === 0) {
    throw new Error(`Project not found: ${projectId}`);
  }

  const registry = new AgentRegistry();
  registry.register({
    id: "backend-developer",
    name: "Backend Developer",
    role: "Software Engineer",
    description: "Develops backend applications, APIs and server logic.",
    capabilities: ["backend", "api", "database", "server", "authentication"],
    instructions:
      "You are a senior backend developer. Specialise in API development, databases, authentication and backend architecture.",
  });
  registry.register({
    id: "frontend-developer",
    name: "Frontend Developer",
    role: "Software Engineer",
    description: "Develops frontend applications and user interfaces.",
    capabilities: ["frontend", "react", "typescript", "interface", "responsive"],
    instructions:
      "You are a senior frontend developer. Specialise in React, TypeScript, responsive design and frontend architecture.",
  });
  registry.register({
    id: "tester",
    name: "Test Engineer",
    role: "Quality Engineer",
    description: "Writes and runs tests and diagnoses validation failures.",
    capabilities: ["test", "testing", "validation", "quality", "regression"],
    instructions:
      "You are a senior test engineer. Test behavior, find regressions, and report precise structured failures.",
  });
  registry.register({
    id: "code-reviewer",
    name: "Code Reviewer",
    role: "Reviewer",
    description:
      "Reviews implementation quality, security, maintainability and acceptance criteria.",
    capabilities: ["review", "security", "quality", "acceptance", "maintainability"],
    instructions:
      "Review changes for correctness, security, maintainability and test coverage. Return blockers and recommendations.",
  });

  const approvalManager = new ApprovalManager();
  approvalManager.loadRequests(state.approvals);
  const taskManager = new TaskManager();
  taskManager.loadTasks(state.tasks);

  const saveState = () =>
    persistence.save({
      projects,
      tasks: taskManager.getAllTasks(),
      approvals: approvalManager.getAllRequests(),
    });

  const legacyTasks = taskManager.getAllTasks().filter((task) => !task.projectId);
  if (legacyTasks.length) {
    if (projects.length !== 1) {
      throw new Error(
        "Saved tasks have no project ownership and multiple projects exist. Assign those tasks to a project before continuing.",
      );
    }
    for (const task of legacyTasks) task.projectId = projects[0]!.id;
    await saveState();
  }

  for (const project of selectedProjects) {
    const existingTasks = taskManager.getAllTasks().filter((task) => task.projectId === project.id);
    if (project.status !== "planning" || existingTasks.length > 0) continue;

    console.log(`\nPlanning project: ${project.name}`);
    const plan = await runProjectManager(JSON.stringify(project, null, 2));
    const addedTasks = addProjectPlanTasks(project, plan.proposedTasks, taskManager);
    project.status = addedTasks.length ? "in_progress" : "completed";
    await saveState();
    console.log(`Saved ${addedTasks.length} tasks for ${project.name}.`);
  }

  taskManager.validateDependencies();
  console.log(`State: ${statePath}`);
  console.table(taskManager.getAllTasks());

  for (const project of selectedProjects) {
    const projectTasks = taskManager.getAllTasks().filter((task) => task.projectId === project.id);
    if (!projectTasks.length) continue;

    await mkdir(project.workspacePath, { recursive: true });
    const orchestrator = new Orchestrator(
      registry,
      approvalManager,
      project.workspacePath,
      saveState,
      project,
      project.id,
    );
    const cycle = await orchestrator.runDevelopmentCycle(taskManager);
    if (cycle.completedTaskIds.length === projectTasks.length) {
      project.status = "completed";
    }
    await saveState();
    console.log(`\nDevelopment cycle: ${project.name}`);
    console.table(cycle);
  }
  } finally {
    await persistence.close?.();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runAgentCycle().catch((error: unknown) => {
    console.error("Application failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
