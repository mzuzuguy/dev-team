import { model } from "../config/model.js";
import { z } from "zod";

// 1. Define the structure of a project plan.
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

// 2. Create a TypeScript type from our schema.
export type ProjectPlan = z.infer<typeof projectPlanSchema>;

// 3. Define what our agent returns.
export interface AgentResponse {
  agent: string;
  task: string;
  result: ProjectPlan;
}

// 4. Execute an agent.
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

  // 5. Extract the response text.
  const responseText =
    typeof response.content === "string"
      ? response.content
      : response.content
          .map((part) =>
            typeof part === "string" ? part : "text" in part ? part.text : "",
          )
          .join("");

  // 6. Convert JSON text into a JavaScript object.
  const jsonStart = responseText.indexOf("{");
  const jsonEnd = responseText.lastIndexOf("}");

  if (jsonStart === -1 || jsonEnd === -1) {
    throw new Error("Agent did not return valid JSON.");
  }

  const jsonText = responseText.slice(jsonStart, jsonEnd + 1);
  const parsedResponse: unknown = JSON.parse(jsonText);

  // 7. Validate the response against our schema.
  const result = projectPlanSchema.parse(parsedResponse);

  console.log(`[${agentName}] Finished.`);

  return {
    agent: agentName,
    task,
    result,
  };
}