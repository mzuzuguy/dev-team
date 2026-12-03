export type ApprovalStatus =
  | "pending"
  | "approved"
  | "rejected";

export class ApprovalManager {
  private requests: Map<string, ApprovalRequest> = new Map();

  requestApproval(
    request: Omit<ApprovalRequest, "status" | "requestedAt">,
  ): ApprovalRequest {
    if (this.requests.has(request.id)) {
      throw new Error(`Approval request already exists: ${request.id}`);
    }

    const approvalRequest: ApprovalRequest = {
      ...request,
      status: "pending",
      requestedAt: new Date(),
    };

    this.requests.set(request.id, approvalRequest);

    return approvalRequest;
  }
}

export interface ApprovalRequest {
  id: string;
  action: string;
  description: string;
  status: ApprovalStatus;
  requestedAt: Date;
}