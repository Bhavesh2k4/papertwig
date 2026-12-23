import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { requireScopes } from "@modelcontextprotocol/server";
import type { McpScope } from "@papertwig/core/mcp";
import type { TickedWorkspace } from "@papertwig/db/mcp";
import type { Db } from "@papertwig/db/outbox";
import type { ConnectionWorkspace } from "@papertwig/db/workspace";
import * as z from "zod";
import type { RecordAction } from "./audit.ts";
import type { Target } from "./calls.ts";

// What every tool is built with, and workspaceTool, through which every tool that touches
// a workspace is registered: it acts only in the workspace the request resolved before it
// ran (calls.ts), and reads it only through repository functions given that WorkspaceId.

export type ToolContext = {
  /** What the request's tool call resolved to; null for anything but a tool call. */
  target: Target | null;
  /** The workspaces this connection reaches (db mcp.ts tickedWorkspaces). */
  ticked: () => Promise<TickedWorkspace[]>;
  /** The request's database connection, opened on first use. */
  db: () => Promise<Db>;
  /** The token's scopes: personal data needs `responses`. */
  scopes: readonly string[];
  /** Who is calling: the person and the AI app (a confirmation code is bound to both). */
  caller: { userId: string; clientId: string };
  now: () => Date;
  /** The key that seals outbox rows (OUTBOX_KEY), for the publish tools. */
  outboxKey: () => Promise<CryptoKey>;
  /** Wakes the jobs Worker for committed outbox rows; a failure is logged, not thrown. */
  enqueue: (jobIds: readonly string[]) => Promise<void>;
  /** Records a change a write or publish tool made (audit.ts); a failure is logged. */
  record: RecordAction;
};

/** Whether the caller may see personal data (names, emails, answers). */
export const personal = (ctx: ToolContext): boolean => ctx.scopes.includes("responses");

/** A tool's answer: its data as JSON text. */
export function result(data: unknown): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(data) }] };
}

export function refusal(text: string): CallToolResult {
  return { isError: true, content: [{ type: "text", text }] };
}

/** An id that is not in this workspace reads the same as one that does not exist. */
export function notFound(what: string): CallToolResult {
  return refusal(`That ${what} was not found in this workspace.`);
}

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
