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
    // Find the specialist.
    const agent = this.registry.get(agentId);

    console.log(`\n[Orchestrator] Assigning task to ${agent.name}`);

    // Execute the specialist.
    const response = await runAgent(
      agent.name,
      agent.instructions,
      task,
    );

    return response.result;
  }
}