
import { runProjectManager } from "./agents/base-agent.js";
import { createProject } from "./projects/project.manager.js";
import type { Project } from "./projects/project.types.js";
import { AgentRegistry } from "./agents/registry.js";
import { Orchestrator } from "./orchestrator/orchestrator.js";
import { TaskManager } from "./tasks/task.manager.js";
import { ApprovalManager } from "./approvals/approval.manager.js";

async function main() {
  // 1. Create the project.
  const project: Project = createProject({
    id: "project-001",
    name: "Panorama General Suppliers",
    description:
      "A business management and product catalog application.",
    requirements: [
      "Manage construction materials",
      "Manage farm equipment",
      "Manage electrical supplies",
    ],
    techStack: ["React", "TypeScript", "NestJS", "PostgreSQL"],
    status: "planning",
    workspacePath: "./workspaces/panorama",
  });

  // 2. Create the agent registry.
  const registry = new AgentRegistry();

  registry.register({
    id: "backend-developer",
    name: "Backend Developer",
    role: "Software Engineer",
    description: "Develops backend applications, APIs and server logic.",
    instructions: `
      You are a senior backend developer.
      You specialise in API development, databases,
      authentication and backend architecture.
    `,
  });

  registry.register({
    id: "frontend-developer",
    name: "Frontend Developer",
    role: "Software Engineer",
    description: "Develops frontend applications and user interfaces.",
    instructions: `
      You are a senior frontend developer.
      You specialise in React, TypeScript,
      responsive design and frontend architecture.
    `,
  });

  // 3. Create the Orchestrator.
  const approvalManager = new ApprovalManager();

  const orchestrator = new Orchestrator(
    registry,
    approvalManager,
    project.workspacePath,
  );

  console.log("\nREGISTERED AGENTS");
  console.table(registry.getAll());

  // 4. Generate the project plan.
  const result = await runProjectManager(
    JSON.stringify(project, null, 2),
  );

  // Create the Task Manager.
const taskManager = new TaskManager();

// Transfer the Project Manager's proposed tasks.
for (const proposedTask of result.proposedTasks) {
  taskManager.addTask({
    ...proposedTask,
    status: "pending",
  });

  const approvalManager = new ApprovalManager();

approvalManager.requestApproval({
  id: "APPROVAL-001",
  action: "CREATE_FILE",
  description: "Create the initial NestJS application structure.",
});

console.log("\nPENDING APPROVALS");
console.table(approvalManager.getAllRequests());

approvalManager.approve("APPROVAL-001");

console.log("\nAFTER APPROVAL");
console.table(approvalManager.getAllRequests());
}

// Display the tasks stored by the Task Manager.
console.log("\nTASKS STORED IN TASK MANAGER");
console.table(taskManager.getAllTasks());

console.log("\nTASKS READY FOR EXECUTION");
console.table(taskManager.getReadyTasks());

  console.log("\nPROJECT:", project.name);

  console.log("\nCONFIRMED REQUIREMENTS");
  console.table(result.confirmedRequirements);

  console.log("\nASSUMPTIONS TO VERIFY");
  console.table(result.assumptionsToVerify);

  console.log("\nQUESTIONS FOR OWNER");
  console.table(result.questionsForOwner);

  console.log("\nPROPOSED TASKS");
  console.table(result.proposedTasks);

  // 5. Delegate work to the Backend Developer.
  const backendResult = await orchestrator.delegate(
    "backend-developer",
    `
      Project: ${project.name}

      Description: ${project.description}

      Technology stack: ${project.techStack.join(", ")}

      Task:
      Propose a backend architecture for this application.

      Explain:
      1. Suggested backend modules.
      2. Database entities.
      3. API endpoints.
      4. Important architectural decisions.

      Do not write or modify files.
      Return your recommendations in a structured format.
    `,
  );

  console.log("\nBACKEND DEVELOPER REPORT");
  console.log(backendResult);
}

main().catch((error: unknown) => {
  console.error("Application failed:", error);
});
