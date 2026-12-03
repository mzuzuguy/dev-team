import { runAgent } from "./agents/base-agent.js";
import { createProject } from "./projects/project.manager.js";
import type { Project } from "./projects/project.types.js";

async function main() {
  // 1. Define the project.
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

  // 2. Give the project information to the AI agent.
  const result = await runAgent(
    "Project Manager",

    `
        You are a senior software project manager.

        Analyse the supplied software project.

        RULES:
        1. Separate confirmed requirements from assumptions.
        2. Never present assumptions as confirmed facts.
        3. Identify questions for the project owner.
        4. Break the project into manageable development tasks.
        5. Give every task a unique ID.
        6. Identify dependencies between tasks.
        7. Assign each task a priority: high, medium, or low.

        IMPORTANT:
        Return ONLY valid JSON.
        Include ALL four required fields.
        If a field has no items, return an empty array.
        Do not use Markdown code blocks.

        Follow this exact structure:

        {
        "confirmedRequirements": [],
        "assumptionsToVerify": [],
        "questionsForOwner": [],
        "proposedTasks": [
            {
            "id": "TASK-001",
            "title": "Example task",
            "description": "Description of the task",
            "priority": "high",
            "dependsOn": []
            }
        ]
        }
        `,

    JSON.stringify(project, null, 2),
  );

  // 3. Display the project plan.
  console.log("\nPROJECT:", project.name);

  console.log("\nCONFIRMED REQUIREMENTS");
  console.table(result.result.confirmedRequirements);

  console.log("\nASSUMPTIONS TO VERIFY");
  console.table(result.result.assumptionsToVerify);

  console.log("\nQUESTIONS FOR OWNER");
  console.table(result.result.questionsForOwner);

  console.log("\nPROPOSED TASKS");
  console.table(result.result.proposedTasks);
}

main().catch((error: unknown) => {
  console.error("Application failed:", error);
});