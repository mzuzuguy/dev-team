import { runAgent } from "./agents/base-agent.js";

async function main() {
  const result = await runAgent(
    "Project Manager",
    `
      You are a senior software project manager.

      Break software projects into manageable tasks.
      Be precise and explain your decisions.
    `,
    `
      We are building Panorama General Suppliers.

      It sells construction materials, farm equipment,
      and electrical supplies.

      The application uses React, TypeScript,
      NestJS and PostgreSQL.

      Identify the main modules needed.
    `,
  );

  console.log("\nAGENT REPORT:");
  console.log(result.result);
}

main().catch((error: unknown) => {
  console.error("Application failed:", error);
  process.exitCode = 1;
});
