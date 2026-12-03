import { AgentRegistry } from "../agents/registry.js";
import { runAgent } from "../agents/base-agent.js";

export class Orchestrator {
  constructor(
    private readonly registry: AgentRegistry,
  ) {}

  async delegate(
    agentId: string,
    task: string,
  ): Promise<string> {
    // Find the requested agent.
    const agent = this.registry.get(agentId);

    console.log(`\nDelegating task to: ${agent.name}`);

    // Execute the agent.
    const response = await runAgent(
      agent.name,
      agent.instructions,
      task,
    );

    return JSON.stringify(response.result, null, 2);
  }
}
