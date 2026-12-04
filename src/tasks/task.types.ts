export type TaskStatus =
  | "pending"
  | "assigned"
  | "in_progress"
  | "awaiting_approval"
  | "completed"
  | "failed"
  | "cancelled";

export type TaskPriority = "high" | "medium" | "low";

export interface DevelopmentTask {
  id: string;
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
}
