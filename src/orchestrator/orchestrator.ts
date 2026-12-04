import { AgentRegistry } from "../agents/registry.js";
import { ApprovalManager } from "../approvals/approval.manager.js";
import { runAgent } from "../agents/base-agent.js";
import type { ApprovalRequest } from "../approvals/approval.manager.js";
import { TaskManager } from "../tasks/task.manager.js";
import type { DevelopmentTask } from "../tasks/task.types.js";
import { createAgentTools } from "../agents/agent-tools.js";
import type { StructuredToolInterface } from "@langchain/core/tools";
import { TerminalTool } from "../tools/terminal.tool.js";
import { WorkspaceTool } from "../tools/workspace.tool.js";
import type { Project } from "../projects/project.types.js";

export interface DevelopmentCycleOptions {
  maxRounds?: number;
  maxAttempts?: number;
}

export interface DevelopmentCycleResult {
  preparedApprovalIds: string[];
  completedTaskIds: string[];
  failedTaskIds: string[];
  pendingTaskIds: string[];
}

export class Orchestrator {
  constructor(
    private readonly registry: AgentRegistry,
    private readonly approvalManager: ApprovalManager,
    workspacePath?: string,
    private readonly onStateChange?: () => void | Promise<void>,
    private readonly projectContext?: Project,
    private readonly projectId?: string,
  ) {
    this.agentTools = workspacePath
      ? createAgentTools(
          new WorkspaceTool(workspacePath, approvalManager),
          new TerminalTool(workspacePath, approvalManager),
        )
      : [];
  }

  private readonly agentTools: StructuredToolInterface[];

  /** Assign every currently executable task to the best matching agent. */
  assignReadyTasks(taskManager: TaskManager): DevelopmentTask[] {
    const assignedTasks: DevelopmentTask[] = [];

    for (const task of taskManager.getReadyTasks(this.projectId)) {
      const agent = this.selectAgent(task);
      taskManager.assignTask(task.id, agent.id);
      assignedTasks.push(task);
    }

    return assignedTasks;
  }

  /** Prepare all currently executable tasks for human approval. */
  prepareReadyTasks(taskManager: TaskManager): ApprovalRequest[] {
    const approvals: ApprovalRequest[] = [];

    for (const task of this.assignReadyTasks(taskManager)) {
      approvals.push(this.requestTaskApproval(taskManager, task.id));
    }

    return approvals;
  }

  /** Execute every approved task, one at a time, respecting dependencies. */
  async processApprovedTasks(taskManager: TaskManager): Promise<string[]> {
    const results: string[] = [];

    for (const task of taskManager.getAllTasks()) {
      if (this.projectId && task.projectId !== this.projectId) continue;
      if (task.status !== "awaiting_approval") {
        continue;
      }

      const approval = task.approvalId
        ? this.approvalManager.getRequest(task.approvalId)
        : undefined;

      if (!approval || approval.status !== "approved") {
        if (approval?.status === "rejected") {
          taskManager.updateStatus(task.id, "cancelled");
          await this.onStateChange?.();
        }
        continue;
      }

      try {
        results.push(await this.executeApprovedTask(taskManager, task.id));
      } catch {
        // The task manager already records the failure; continue with other tasks.
      }
    }

    return results;
  }

  /** Request human approval before a task is allowed to run. */
  requestTaskApproval(taskManager: TaskManager, taskId: string): ApprovalRequest {
    const task = taskManager.getTask(taskId);

    if (task.status !== "pending" && task.status !== "assigned") {
      throw new Error(`Task is not ready for approval: ${taskId}`);
    }

    if (
      task.status === "pending" &&
      !taskManager.getReadyTasks(this.projectId).some((readyTask) => readyTask.id === taskId)
    ) {
      throw new Error(`Task dependencies are not complete: ${taskId}`);
    }

    const approvalId = `TASK-APPROVAL-${task.id}-${(task.attempts ?? 0) + 1}`;
    const approval = this.approvalManager.requestApproval({
      id: approvalId,
      action: "EXECUTE_TASK",
      description: `Execute development task ${task.id}: ${task.title}`,
    });

    task.approvalId = approval.id;
    taskManager.updateStatus(task.id, "awaiting_approval");
    taskManager.recordActivity(task.id, "awaiting_approval", "Waiting for approval to start.");
    return approval;
  }

  /** Execute a task only after its approval request has been approved. */
  async executeApprovedTask(
    taskManager: TaskManager,
    taskId: string,
  ): Promise<string> {
    const task = taskManager.getTask(taskId);
    if (!task.approvalId) {
      throw new Error(`Task has no approval request: ${task.id}`);
    }

    const approval = this.approvalManager.getRequest(task.approvalId);

    if (approval.status !== "approved") {
      throw new Error(
        `Task ${task.id} cannot execute until its approval is approved.`,
      );
    }

    if (!task.assignedAgent) {
      const agent = this.selectAgent(task);
      taskManager.assignTask(task.id, agent.id);
    }

    taskManager.updateStatus(task.id, "in_progress");
    taskManager.incrementAttempts(task.id);
    taskManager.recordActivity(task.id, "running", `Attempt ${task.attempts}: agent started work.`);

    try {
      await this.onStateChange?.();
      const result = await this.delegate(
        task.assignedAgent!,
        [
          ...(this.projectContext
            ? [
                "Project context:",
                JSON.stringify({
                  name: this.projectContext.name,
                  description: this.projectContext.description,
                  requirements: this.projectContext.requirements,
                  techStack: this.projectContext.techStack,
                }, null, 2),
              ]
            : []),
          `Task: ${task.title}`,
          task.description,
          "Project delivery standard: create or update the project's README and relevant docs as part of the work. Document prerequisites, local setup, required environment variables without secrets, how to run/build/test the app, key architecture or API behavior, and deployment steps when relevant. Keep docs aligned with actual implementation.",
          ...task.dependsOn.flatMap((dependencyId) => {
            const dependency = taskManager.getTask(dependencyId);
            return dependency.result
              ? [`Completed dependency ${dependency.id} (${dependency.title}):`, dependency.result]
              : [];
          }),
          "",
          `Approved execution ID: ${task.approvalId}`,
          "Pass that approval ID to every workspace or terminal tool call.",
        ].join("\n\n"),
        this.agentTools,
        async (toolName, phase) => {
          const toolLabels: Record<string, string> = {
            read_workspace_file: "Read a workspace file",
            write_workspace_file: "Wrote a workspace file",
            list_workspace_directory: "Listed a workspace directory",
            create_workspace_directory: "Created a workspace directory",
            run_workspace_command: "Ran an approved workspace command",
          };
          const label = toolLabels[toolName] ?? "Used an approved tool";
          taskManager.recordActivity(
            task.id,
            "tool",
            phase === "started" ? `${label} (started).` : `${label} (completed).`,
          );
          await this.onStateChange?.();
        },
      );
      taskManager.recordResult(task.id, result);
      taskManager.updateStatus(task.id, "completed");
      taskManager.recordActivity(task.id, "completed", "Agent finished and returned a result.");
      await this.onStateChange?.();
      return result;
    } catch (error: unknown) {
      taskManager.recordFailure(task.id, error);
      taskManager.updateStatus(task.id, "failed");
      await this.onStateChange?.();
      throw error;
    }
  }

  async runDevelopmentCycle(
    taskManager: TaskManager,
    options: DevelopmentCycleOptions = {},
  ): Promise<DevelopmentCycleResult> {
    const maxRounds = options.maxRounds ?? 10;
    const maxAttempts = options.maxAttempts ?? 3;
    const preparedApprovalIds: string[] = [];
    const cycleTasks = () =>
      taskManager
        .getAllTasks()
        .filter((task) => !this.projectId || task.projectId === this.projectId);

    for (let round = 0; round < maxRounds; round += 1) {
      const approvals = this.prepareReadyTasks(taskManager);
      preparedApprovalIds.push(...approvals.map((approval) => approval.id));
      if (approvals.length > 0) {
        await this.onStateChange?.();
      }

      await this.processApprovedTasks(taskManager);

      let retriedTask = false;
      for (const task of cycleTasks()) {
        if (task.status === "failed" && (task.attempts ?? 0) < maxAttempts) {
          taskManager.retryTask(task.id);
          retriedTask = true;
        }
      }
      if (retriedTask) {
        await this.onStateChange?.();
      }

      const hasApprovedWork = cycleTasks().some(
        (task) => task.status === "awaiting_approval" && task.approvalId,
      );

      if (!retriedTask && approvals.length === 0 && !hasApprovedWork) {
        break;
      }
    }

    return {
      preparedApprovalIds,
      completedTaskIds: cycleTasks()
        .filter((task) => task.status === "completed")
        .map((task) => task.id),
      failedTaskIds: cycleTasks()
        .filter((task) => task.status === "failed")
        .map((task) => task.id),
      pendingTaskIds: cycleTasks()
        .filter(
          (task) =>
            task.status !== "completed" &&
            task.status !== "failed" &&
            task.status !== "cancelled",
        )
        .map((task) => task.id),
    };
  }

  async delegate(
    agentId: string,
    task: string,
    tools: StructuredToolInterface[] = [],
    onToolCall?: (toolName: string, phase: "started" | "completed") => void | Promise<void>,
  ): Promise<string> {
    // Find the specialist.
    const agent = this.registry.get(agentId);

    console.log(`\n[Orchestrator] Assigning task to ${agent.name}`);

    // Execute the specialist.
    const response = await runAgent(
      agent.name,
      agent.instructions,
      task,
      { tools, onToolCall },
    );

    return response.result;
  }

  private selectAgent(task: DevelopmentTask) {
    const taskText = `${task.title} ${task.description}`.toLowerCase();
    const agents = this.registry.getAll();

    if (agents.length === 0) {
      throw new Error("No agents are registered.");
    }

    return agents.reduce((best, candidate) => {
      const candidateText = `${candidate.name} ${candidate.role} ${candidate.description} ${(candidate.capabilities ?? []).join(" ")}`
        .toLowerCase();
      const score = candidateText
        .split(/[^a-z0-9]+/)
        .filter((word) => word.length > 2 && taskText.includes(word))
        .length;
      const bestText = `${best.name} ${best.role} ${best.description} ${(best.capabilities ?? []).join(" ")}`.toLowerCase();
      const bestScore = bestText
        .split(/[^a-z0-9]+/)
        .filter((word) => word.length > 2 && taskText.includes(word))
        .length;

      return score > bestScore ? candidate : best;
    });
  }
}
