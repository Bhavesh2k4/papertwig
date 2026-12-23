import { type CallToolResult, McpServer, requireScopes } from "@modelcontextprotocol/server";
import type { McpScope } from "@papertwig/core/mcp";
import type { TickedWorkspace } from "@papertwig/db/mcp";
import type { ConnectionWorkspace } from "@papertwig/db/workspace";
import * as z from "zod";
import { LIST_TOOL, type Target } from "./calls.ts";

// The MCP server one request is served by (stateless: built per request). Tools come in
// slices 3 to 5; every one that touches a workspace is registered with workspaceTool, so
// it acts only in the workspace the request resolved before it ran (calls.ts).

export type ToolContext = {
  /** What the request's tool call resolved to; null for anything but a tool call. */
  target: Target | null;
  /** The workspaces this connection reaches (db mcp.ts tickedWorkspaces). */
  ticked: () => Promise<TickedWorkspace[]>;
};

export type ServerFactory = (ctx: ToolContext) => McpServer;

export const buildServer: ServerFactory = (ctx) => {
  const server = new McpServer({ name: "papertwig", version: "1.0.0" });
  server.registerTool(
    LIST_TOOL,
    {
      title: "List workspaces",
      description:
        "Lists the Papertwig workspaces this app can reach, with their ids. Other tools take one of these ids as `workspace`; when only one workspace is listed, they need none.",
      annotations: { readOnlyHint: true, openWorldHint: false },
      scopeChallenge: requireScopes("read"),
    },
    () => listWorkspaces(ctx),
  );
  return server;
};

async function listWorkspaces(ctx: ToolContext): Promise<CallToolResult> {
  const ticked = await ctx.ticked();
  if (ticked.length === 0) {
    return refusal(
      "This app reaches no workspace. Tick one for it in Papertwig: Account › Connected AI apps.",
    );
  }
  if (!ticked.some((w) => w.usable)) return refusal(UPGRADE);
  const workspaces = ticked.map(({ id, name, role, usable }) =>
    usable ? { id, name, role } : { id, name, role, unavailable: UPGRADE },
  );
  return { content: [{ type: "text", text: JSON.stringify({ workspaces }) }] };
}

const UPGRADE =
  "Connecting an AI app needs Starter or Pro. The workspace's owner can upgrade in Papertwig's Billing settings.";

const REFUSED: Readonly<Record<"pick" | "not_allowed", string>> = {
  pick: "Name a workspace: call list_workspaces and pass one of its ids as `workspace`.",
  not_allowed:
    "This app can't reach that workspace. It must be ticked for this app in Papertwig (Account › Connected AI apps), you must still be a member, and its owner must be on Starter or Pro. Call list_workspaces to see the workspaces it can reach.",
};

/** The workspace argument every workspace tool takes. */
const WorkspaceArg = z
  .string()
  .max(64)
  .optional()
  .describe("The workspace's id from list_workspaces. Not needed when only one is listed.");

/**
 * Registers a tool that acts in one workspace. It runs only when the request resolved to a
 * workspace this connection may act in right now, and only that one; otherwise it answers
 * with why (calls.ts resolveTarget). `scope` is the OAuth scope the tool needs.
 */
export function workspaceTool<S extends z.ZodRawShape>(
  server: McpServer,
  ctx: ToolContext,
  name: string,
  config: { title: string; description: string; scope: McpScope; readOnly: boolean; input: S },
  run: (workspace: ConnectionWorkspace, args: z.infer<z.ZodObject<S>>) => Promise<CallToolResult>,
): void {
  const own = z.object(config.input);
  server.registerTool(
    name,
    {
      title: config.title,
      description: config.description,
      inputSchema: own.extend({ workspace: WorkspaceArg }),
      annotations: { readOnlyHint: config.readOnly, openWorldHint: false },
      scopeChallenge: requireScopes(config.scope),
    },
    // The SDK has checked the arguments against inputSchema; they are read again here
    // to keep the tool's own types without a cast.
    async (input: unknown) => {
      const target = ctx.target;
      if (target?.kind !== "workspace") {
        return refusal(REFUSED[target?.reason === "pick" ? "pick" : "not_allowed"]);
      }
      // The request was resolved from the same body; a different id here would mean the
      // two reads disagree, so refuse rather than act.
      const named = Named.safeParse(input);
      const args = own.safeParse(input);
      if (!named.success || !args.success) return refusal("Invalid arguments.");
      const id = named.data.workspace;
      if (id !== undefined && id !== target.workspace.id) return refusal(REFUSED.not_allowed);
      return run(target.workspace, args.data);
    },
  );
}

const Named = z.object({ workspace: WorkspaceArg });

function refusal(text: string): CallToolResult {
  return { isError: true, content: [{ type: "text", text }] };
}
