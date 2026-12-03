import { model } from "../config/model.js";
import { z } from "zod";

const projectPlanSchema = z.object({
  confirmedRequirements: z.array(z.string()),
  assumptionsToVerify: z.array(z.string()),
  questionsForOwner: z.array(z.string()),
  proposedTasks: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      description: z.string(),
      priority: z.enum(["high", "medium", "low"]),
      dependsOn: z.array(z.string()),
    }),
  ),
});

export type ProjectPlan = z.infer<typeof projectPlanSchema>;

export interface AgentResponse {
  agent: string;
  task: string;
  result: string;
}

// General-purpose agent execution.
export async function runAgent(
  agentName: string,
  instructions: string,
  task: string,
): Promise<AgentResponse> {
  console.log(`\n[${agentName}] Working...`);

  const response = await model.invoke([
    {
      role: "system",
      content: instructions,
    },
    {
      role: "user",
      content: task,
    },
  ]);

  const result =
    typeof response.content === "string"
      ? response.content
      : response.content
          .map((part) =>
            typeof part === "string" ? part : "text" in part ? part.text : "",
          )
          .join("");

  console.log(`[${agentName}] Finished.`);

  return {
    agent: agentName,
    task,
    result,
  };
}

// Project Manager execution with structured validation.
export async function runProjectManager(
  task: string,
): Promise<ProjectPlan> {
  const instructions = `
    You are a senior software project manager.

    Analyse the supplied software project.

    Separate confirmed requirements from assumptions.
    Identify questions for the project owner.
    Break the project into manageable development tasks.
    Give every task a unique ID.
    Identify task dependencies.
    Assign priorities: high, medium, or low.

    Return ONLY valid JSON.
    Include all four required fields.
    Use empty arrays when there are no items.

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
  `;

  const response = await runAgent(
    "Project Manager",
    instructions,
    task,
  );

  const jsonStart = response.result.indexOf("{");
  const jsonEnd = response.result.lastIndexOf("}");

  if (jsonStart === -1 || jsonEnd === -1) {
    throw new Error("Project Manager did not return valid JSON.");
  }

  const parsed: unknown = JSON.parse(
    response.result.slice(jsonStart, jsonEnd + 1),
  );

  return projectPlanSchema.parse(parsed);
}