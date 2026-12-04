import { ApprovalManager } from "../approvals/approval.manager.js";
import { JsonPersistence } from "../persistence/json.persistence.js";
import type { DevTeamState } from "../persistence/persistence.types.js";

export type ApprovalDecision = "approve" | "reject";

export class DashboardService {
  private mutationQueue: Promise<void> = Promise.resolve();

  constructor(private readonly persistence: JsonPersistence) {}

  getSnapshot(): Promise<DevTeamState> {
    return this.persistence.load();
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
        tasks:
          decision === "reject"
            ? state.tasks.map((task) =>
                task.approvalId === approvalId
                  ? { ...task, status: "cancelled" as const }
                  : task,
              )
            : state.tasks,
      };

      await this.persistence.save(nextState);
      return nextState;
    });

    this.mutationQueue = operation.then(
      () => undefined,
      () => undefined,
    );
    return operation;
  }
}
