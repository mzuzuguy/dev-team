import { model } from "../config/model.js";

export interface AgentResponse {
  agent: string;
  task: string;
  result: string;
}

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
      : JSON.stringify(response.content);

  console.log(`[${agentName}] Finished.`);

  return {
    agent: agentName,
    task,
    result,
  };
}
