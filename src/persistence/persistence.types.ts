import type { ApprovalRequest } from "../approvals/approval.manager.js";
import type { Project } from "../projects/project.types.js";
import type { DevelopmentTask } from "../tasks/task.types.js";

export interface DevTeamState {
  projects: Project[];
  tasks: DevelopmentTask[];
  approvals: ApprovalRequest[];
}

export interface StateRepository {
  load(): Promise<DevTeamState>;
  save(state: DevTeamState): Promise<void>;
  close?(): Promise<void>;
}

export const emptyDevTeamState = (): DevTeamState => ({
  projects: [],
  tasks: [],
  approvals: [],
});
