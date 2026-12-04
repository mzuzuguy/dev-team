import { runProjectManager } from "./agents/base-agent.js";
import { createProject } from "./projects/project.manager.js";
import type { Project } from "./projects/project.types.js";
import { AgentRegistry } from "./agents/registry.js";
import { Orchestrator } from "./orchestrator/orchestrator.js";
import { TaskManager } from "./tasks/task.manager.js";
import { ApprovalManager } from "./approvals/approval.manager.js";
import { JsonPersistence } from "./persistence/json.persistence.js";
import { loadRuntimeConfig } from "./config/runtime.js";

async function main() {
  const config = loadRuntimeConfig();
  const statePath = process.argv[2] ?? config.DEV_TEAM_STATE_PATH;
  const persistence = new JsonPersistence(statePath);
  const state = await persistence.load();

  const project: Project = createProject({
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

  const projectToUse =
    state.projects.find((item) => item.id === project.id) ?? project;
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
      projects: [projectToUse],
      tasks: taskManager.getAllTasks(),
      approvals: approvalManager.getAllRequests(),
    });

  const orchestrator = new Orchestrator(
    registry,
    approvalManager,
    projectToUse.workspacePath,
    saveState,
    projectToUse,
  );

  if (state.projects.length === 0) {
    const result = await runProjectManager(
      JSON.stringify(projectToUse, null, 2),
    );

    for (const proposedTask of result.proposedTasks) {
      taskManager.addTask({
        ...proposedTask,
        status: "pending",
      });
    }

    taskManager.validateDependencies();
    await saveState();
    console.log("\nProject planning persisted.");
  } else {
    console.log("\nRestored persisted project state.");
  }

  taskManager.validateDependencies();
  console.log(`State: ${statePath}`);
  console.table(taskManager.getAllTasks());

  const cycle = await orchestrator.runDevelopmentCycle(taskManager);

  await saveState();
  console.log("\nDevelopment cycle:");
  console.table(cycle);
}

main().catch((error: unknown) => {
  console.error(
    "Application failed:",
    error instanceof Error ? error.message : error,
  );
  process.exitCode = 1;
});
