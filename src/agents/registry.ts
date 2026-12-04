export interface AgentDefinition {
  id: string;
  name: string;
  role: string;
  description: string;
  instructions: string;
  capabilities?: string[];
}

export class AgentRegistry {
  private agents: Map<string, AgentDefinition> = new Map();

  register(agent: AgentDefinition): void {
    if (this.agents.has(agent.id)) {
      throw new Error(`Agent already registered: ${agent.id}`);
    }

    this.agents.set(agent.id, agent);
  }

  get(agentId: string): AgentDefinition {
    const agent = this.agents.get(agentId);

    if (!agent) {
      throw new Error(`Agent not found: ${agentId}`);
    }

    return agent;
  }

  getAll(): AgentDefinition[] {
    return Array.from(this.agents.values());
  }
}
