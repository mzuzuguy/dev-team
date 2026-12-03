import { ApprovalManager } from "../approvals/approval.manager.js";

export function requireApproval(
  approvalManager: ApprovalManager,
  approvalId: string,
  action: string,
): void {
  const approval = approvalManager.getRequest(approvalId);

  if (approval.action !== action && approval.action !== "EXECUTE_TASK") {
    throw new Error(
      `Approval ${approvalId} authorises ${approval.action}, not ${action}.`,
    );
  }

  if (approval.status !== "approved") {
    throw new Error(`Approval is not approved: ${approvalId}`);
  }
}
