import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ApprovalManager } from "../approvals/approval.manager.js";
import type { DevTeamState, StateRepository } from "../persistence/persistence.types.js";
import { createProject } from "../projects/project.manager.js";

const projectSubmissionSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(5000),
  requirements: z.array(z.string().trim().min(1).max(500)).max(100),
  techStack: z.array(z.string().trim().min(1).max(100)).max(50),
  workspacePath: z.string().trim().min(1).max(500).optional(),
});

export type ApprovalDecision = "approve" | "reject";

export class DashboardService {
  private mutationQueue: Promise<void> = Promise.resolve();

  constructor(
    private readonly persistence: StateRepository,
    private readonly enqueueProject?: (projectId: string) => Promise<void>,
  ) {}

  getSnapshot(): Promise<DevTeamState> {
    return this.persistence.load();
  }

  createProject(input: unknown): Promise<DevTeamState> {
    const operation = this.mutationQueue.then(async () => {
      const submission = projectSubmissionSchema.parse(input);
      const state = await this.persistence.load();
      const id = randomUUID();
      const workspacePath = submission.workspacePath ??
        `./workspaces/${submission.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project"}-${id.slice(0, 8)}`;
      const project = createProject({
        ...submission,
        workspacePath,
        id: `project-${id}`,
        status: "planning",
      });
      const nextState = { ...state, projects: [...state.projects, project] };
      await this.persistence.save(nextState);
      await this.enqueueProject?.(project.id);
      return nextState;
    });

    this.mutationQueue = operation.then(
      () => undefined,
      () => undefined,
    );
    return operation;
  }

  decide(approvalId: string, decision: ApprovalDecision): Promise<DevTeamState> {
    const operation = this.mutationQueue.then(async () => {
      const state = await this.persistence.load();
      const approvalManager = new ApprovalManager();
      approvalManager.loadRequests(state.approvals);

      if (decision === "approve") {
        approvalManager.approve(approvalId);
      } else {
        approvalManager.reject(approvalId);
      }

      const nextState: DevTeamState = {
        ...state,
        approvals: approvalManager.getAllRequests(),
        tasks: state.tasks.map((task) => {
          if (task.approvalId !== approvalId) return task;
          const message = decision === "approve"
            ? this.enqueueProject ? "Approval granted; project work was queued." : "Approval granted; task will start on the next agent run."
            : "Approval was rejected; task cancelled.";
          return {
            ...task,
            ...(decision === "reject" ? { status: "cancelled" as const } : {}),
            activity: [
              ...(task.activity ?? []),
              {
                at: new Date().toISOString(),
                stage: decision === "reject" ? "cancelled" as const : "awaiting_approval" as const,
                message,
              },
            ].slice(-100),
          };
        }),
      };

      await this.persistence.save(nextState);
      if (decision === "approve" && this.enqueueProject) {
        const projectId = state.tasks.find((task) => task.approvalId === approvalId)?.projectId;
        if (projectId) await this.enqueueProject(projectId);
      }
      return nextState;
    });

    this.mutationQueue = operation.then(
      () => undefined,
      () => undefined,
    );
    return operation;
  }
}
