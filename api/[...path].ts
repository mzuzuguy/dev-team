import type { IncomingMessage, ServerResponse } from "node:http";
import { getVercelDashboardHandler } from "../dist/dashboard/vercel-entry.js";

export default async function handler(request: IncomingMessage, response: ServerResponse): Promise<void> {
  if (request.url === "/api/index" || request.url?.startsWith("/api/index?")) {
    request.url = request.url.replace(/^\/api\/index/, "") || "/";
  }
  await getVercelDashboardHandler().handle(request, response);
}
