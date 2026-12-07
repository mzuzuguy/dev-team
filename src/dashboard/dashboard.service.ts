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

export interface DashboardActor {
  userId: string;
  role: "admin" | "member";
}

const localActor: DashboardActor = { userId: "local", role: "admin" };

function scopeState(state: DevTeamState, actor: DashboardActor): DevTeamState {
  if (actor.role === "admin") return state;
  const projects = state.projects.filter((project) => project.ownerId === actor.userId);
  const projectIds = new Set(projects.map((project) => project.id));
  const tasks = state.tasks.filter((task) => task.projectId && projectIds.has(task.projectId));
  const approvalIds = new Set(tasks.map((task) => task.approvalId).filter((id): id is string => Boolean(id)));
  return {
    projects,
    tasks,
    approvals: state.approvals.filter((approval) => approvalIds.has(approval.id)),
  };
}

export class DashboardService {
  private mutationQueue: Promise<void> = Promise.resolve();

  constructor(
    private readonly persistence: StateRepository,
    private readonly enqueueProject?: (projectId: string) => Promise<void>,
  ) {}

  async getSnapshot(actor: DashboardActor = localActor): Promise<DevTeamState> {
    return scopeState(await this.persistence.load(), actor);
  }

  createProject(input: unknown, actor: DashboardActor = localActor): Promise<DevTeamState> {
    const operation = this.mutationQueue.then(async () => {
      const submission = projectSubmissionSchema.parse(input);
      const state = await this.persistence.load();
      const id = randomUUID();
      const projectSlug = submission.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project";
      const ownerNamespace = actor.userId.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "") || "account";
      const workspacePath = actor.role === "admin" && submission.workspacePath
        ? submission.workspacePath
        : actor.userId === "local"
          ? `./workspaces/${projectSlug}-${id.slice(8, 16)}`
          : `./workspaces/${ownerNamespace}/${projectSlug}-${id.slice(8, 16)}`;
      const project = createProject({
        ...submission,
        workspacePath,
        id: `project-${id}`,
        ownerId: actor.userId === "local" ? undefined : actor.userId,
        status: "planning",
      });
      const nextState = { ...state, projects: [...state.projects, project] };
      await this.persistence.save(nextState);
      await this.enqueueProject?.(project.id);
      return scopeState(nextState, actor);
    });

    this.mutationQueue = operation.then(
      () => undefined,
      () => undefined,
    );
    return operation;
  }

  decide(approvalId: string, decision: ApprovalDecision, actor: DashboardActor = localActor): Promise<DevTeamState> {
    const operation = this.mutationQueue.then(async () => {
      const state = await this.persistence.load();
      const approvalTasks = state.tasks.filter((task) => task.approvalId === approvalId);
      if (actor.role !== "admin" && !approvalTasks.some((task) =>
        state.projects.some((project) => project.id === task.projectId && project.ownerId === actor.userId),
      )) {
        throw new Error("Approval request not found.");
      }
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
      return scopeState(nextState, actor);
    });

    this.mutationQueue = operation.then(
      () => undefined,
      () => undefined,
    );
    return operation;
  }
}
