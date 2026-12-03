
export type ApprovalStatus =
  | "pending"
  | "approved"
  | "rejected";

export interface ApprovalRequest {
  id: string;
  action: string;
  description: string;
  status: ApprovalStatus;
  requestedAt: Date;
}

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

  getAllRequests(): ApprovalRequest[] {
    return Array.from(this.requests.values());
  }

  approve(requestId: string): void {
    const request = this.requests.get(requestId);

    if (!request) {
      throw new Error(`Approval request not found: ${requestId}`);
    }

    if (request.status !== "pending") {
      throw new Error(`Request has already been ${request.status}.`);
    }

    request.status = "approved";
  }

  reject(requestId: string): void {
    const request = this.requests.get(requestId);

    if (!request) {
      throw new Error(`Approval request not found: ${requestId}`);
    }

    if (request.status !== "pending") {
      throw new Error(`Request has already been ${request.status}.`);
    }

    request.status = "rejected";
  }
}
