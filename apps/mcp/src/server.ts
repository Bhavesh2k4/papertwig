import { McpServer, requireScopes } from "@modelcontextprotocol/server";
import { LIST_TOOL } from "./calls.ts";
import { refusal, result, type ToolContext } from "./tool.ts";
import { registerBoardTools } from "./tools/boards.ts";
import { registerDraftTools } from "./tools/drafts.ts";
import { registerFormTools } from "./tools/forms.ts";
import { registerPublishTools } from "./tools/publish.ts";

// The MCP server one request is served by (stateless: built per request): list_workspaces
// here, the workspace tools in tools/ (registered through tool.ts workspaceTool).

export type { ToolContext } from "./tool.ts";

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
  registerFormTools(server, ctx);
  registerBoardTools(server, ctx);
  registerDraftTools(server, ctx);
  registerPublishTools(server, ctx);
  return server;
};

async function listWorkspaces(ctx: ToolContext) {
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
  return result({ workspaces });
}

const UPGRADE =
  "Connecting an AI app needs Starter or Pro. The workspace's owner can upgrade in Papertwig's Billing settings.";
