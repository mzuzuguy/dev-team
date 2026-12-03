import { runAgent } from "./agents/base-agent.js";

async function main() {
  const result = await runAgent(
    "Project Manager",

    `
      You are a senior software project manager.

      Your responsibility is to plan software projects
      based on confirmed business requirements.

      IMPORTANT RULES:

      1. Separate confirmed requirements from assumptions.
      2. Never present an assumption as a confirmed fact.
      3. Identify questions that need answers from the business owner.
      4. Break development into manageable tasks.
      5. Give every task a unique ID.
      6. Identify dependencies between tasks.
      7. Assign each task a priority: high, medium, or low.

      Return ONLY valid JSON.

      Follow this exact structure:

      {
        "confirmedRequirements": [],
        "assumptionsToVerify": [],
        "questionsForOwner": [],
        "proposedTasks": [
          {
            "id": "TASK-001",
            "title": "",
            "description": "",
            "priority": "high",
            "dependsOn": []
          }
        ]
      }
    `,

    `
      We are building Panorama General Suppliers.

      The application will use:
      - React
      - TypeScript
      - NestJS
      - PostgreSQL

      The business sells:
      - Construction materials
      - Farm equipment
      - Electrical supplies

      We do not yet have complete business requirements.

      Analyse the available information and create
      an initial project plan.
    `,
  );

  console.log("\nPROJECT PLAN");

  console.log("\n1. CONFIRMED REQUIREMENTS");
  console.table(result.result.confirmedRequirements);

  console.log("\n2. ASSUMPTIONS TO VERIFY");
  console.table(result.result.assumptionsToVerify);

  console.log("\n3. QUESTIONS FOR THE BUSINESS OWNER");
  console.table(result.result.questionsForOwner);

  console.log("\n4. PROPOSED DEVELOPMENT TASKS");
  console.table(result.result.proposedTasks);
}

main().catch((error: unknown) => {
  console.error("Application failed:", error);
  process.exitCode = 1;
});