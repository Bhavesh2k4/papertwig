import { type McpActionDetail, recordMcpAction } from "@papertwig/db/mcp-action";
import type { Db } from "@papertwig/db/outbox";
import type { ConnectionWorkspace } from "@papertwig/db/workspace";
import { type LogFields, log } from "@papertwig/platform/log";

// Recording what AI apps changed (Phase 8b slice 6). A write or publish tool records after
// its change succeeds, with ids, numbers and tags only. The change is already made, so a failed
// record is logged (ids only, with the request id) and the tool still answers (owner,
// 2026-12-23: record after, not in the change's transaction).

export type RecordAction = (
  workspace: ConnectionWorkspace,
  tool: string,
  detail: McpActionDetail,
) => Promise<void>;

export function recorder(deps: {
  db: () => Promise<Db>;
  caller: { userId: string; clientId: string };
  now: () => Date;
  fields: LogFields;
}): RecordAction {
  return async (workspace, tool, detail) => {
    try {
      await recordMcpAction(workspace.id, await deps.db(), {
        ...deps.caller,
        tool,
        detail,
        now: deps.now(),
      });
    } catch (error) {
      log.warn("mcp.audit", {
        ...deps.fields,
        workspaceId: workspace.id,
        error: error instanceof Error ? error.name : "unknown",
      });
    }
  };
}
