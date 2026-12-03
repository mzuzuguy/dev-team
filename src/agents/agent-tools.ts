import { tool, type StructuredToolInterface } from "@langchain/core/tools";
import { z } from "zod";
import { TerminalTool } from "../tools/terminal.tool.js";
import { WorkspaceTool } from "../tools/workspace.tool.js";

export function createAgentTools(
  workspaceTool: WorkspaceTool,
  terminalTool: TerminalTool,
): StructuredToolInterface[] {
  return [
    tool(
      async ({ relativePath, approvalId }) =>
        workspaceTool.readFile(relativePath, approvalId),
      {
        name: "read_workspace_file",
        description: "Read a UTF-8 file inside the approved workspace.",
        schema: z.object({
          relativePath: z.string(),
          approvalId: z.string(),
        }),
      },
    ),
    tool(
      async ({ relativePath, content, approvalId }) => {
        await workspaceTool.writeFile(relativePath, content, approvalId);
        return `Wrote ${relativePath}`;
      },
      {
        name: "write_workspace_file",
        description: "Write a UTF-8 file inside the approved workspace.",
        schema: z.object({
          relativePath: z.string(),
          content: z.string(),
          approvalId: z.string(),
        }),
      },
    ),
    tool(
      async ({ relativePath, approvalId }) => {
        const entries = await workspaceTool.listDirectory(
          relativePath,
          approvalId,
        );
        return JSON.stringify(entries);
      },
      {
        name: "list_workspace_directory",
        description: "List entries in a directory inside the approved workspace.",
        schema: z.object({
          relativePath: z.string(),
          approvalId: z.string(),
        }),
      },
    ),
    tool(
      async ({ relativePath, approvalId }) => {
        await workspaceTool.createDirectory(relativePath, approvalId);
        return `Created directory ${relativePath}`;
      },
      {
        name: "create_workspace_directory",
        description: "Create a directory inside the approved workspace.",
        schema: z.object({
          relativePath: z.string(),
          approvalId: z.string(),
        }),
      },
    ),
    tool(
      async ({ command, args, approvalId }) => {
        const result = await terminalTool.run(command, args, approvalId);
        return JSON.stringify(result);
      },
      {
        name: "run_workspace_command",
        description: "Run an approved non-shell command in the workspace.",
        schema: z.object({
          command: z.string(),
          args: z.array(z.string()),
          approvalId: z.string(),
        }),
      },
    ),
  ];
}
