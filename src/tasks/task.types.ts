export type TaskStatus =
  | "pending"
  | "assigned"
  | "in_progress"
  | "awaiting_approval"
  | "completed"
  | "failed"
  | "cancelled";

export type TaskPriority = "high" | "medium" | "low";

export type TaskActivityStage =
  | "assigned"
  | "awaiting_approval"
  | "running"
  | "tool"
  | "completed"
  | "failed"
  | "cancelled"
  | "retry";

export interface TaskActivity {
  at: string;
  stage: TaskActivityStage;
  message: string;
}

export interface DevelopmentTask {
  id: string;
  projectId?: string;
  title: string;
  description: string;
  priority: TaskPriority;
  dependsOn: string[];
  assignedAgent?: string;
  approvalId?: string;
  status: TaskStatus;
  result?: string;
  error?: string;
  attempts?: number;
  activity?: TaskActivity[];
}
