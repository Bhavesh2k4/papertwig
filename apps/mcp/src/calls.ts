import { PLANS, type PlanKey } from "@papertwig/core/plans";
import type { ConnectionWorkspace } from "@papertwig/db/workspace";
import type { McpCaller } from "@papertwig/platform/mcp-token";
import type { ToolCall } from "./request.ts";

// Which workspace a tool call acts in, and whose call limits it counts against (Phase 8b
// slice 2; owner-approved plan, 2026-12-23):
// - A call that resolves to a workspace counts against the workspace owner's account: its
//   plan's calls a minute (at the edge) and a day (Postgres), shared by every connection
//   that reaches that account's workspaces.
// - Any other call (list_workspaces, or a workspace the app can't reach) counts against the
//   caller's own minute key at Starter's rate and never against a day: it reads nothing of
//   any workspace, but can't be made without limit either.

/** The tool that lists the workspaces; it acts in none. */
export const LIST_TOOL = "list_workspaces";

export type Target =
  | { kind: "workspace"; workspace: ConnectionWorkspace }
  | {
      kind: "none";
      /** list: the list tool. pick: no workspace named and not exactly one ticked. */
      reason: "list" | "pick" | "not_allowed";
    };

export type Lookups = {
  /** workspace.ts connectionWorkspace, for this caller. */
  workspace: (workspaceId: string) => Promise<ConnectionWorkspace | null>;
  /** db mcp.ts connectionWorkspaceIds, for this caller. */
  tickedIds: () => Promise<string[]>;
};

export async function resolveTarget(call: ToolCall, lookups: Lookups): Promise<Target> {
  if (call.tool === LIST_TOOL) return { kind: "none", reason: "list" };
  let workspaceId = call.workspace;
  if (workspaceId === undefined) {
    const ticked = await lookups.tickedIds();
    if (ticked.length !== 1) return { kind: "none", reason: "pick" };
    workspaceId = ticked[0];
  }
  const workspace = workspaceId === undefined ? null : await lookups.workspace(workspaceId);
  return workspace ? { kind: "workspace", workspace } : { kind: "none", reason: "not_allowed" };
}

/** The paid plans with a per-minute binding; Free has none, so its calls are refused. */
export type MinutePlan = "starter" | "pro";

export type Meters = {
  /** One call on the plan's per-minute binding under `key`; false when over. */
  minute: (plan: MinutePlan, key: string) => Promise<boolean>;
  /** One call on the account's day (db takeDailyCall); false when the day is full. */
  day: (ownerId: string, limit: number) => Promise<boolean>;
};

export type Charge =
  | { ok: true }
  | { ok: false; per: "minute" | "day"; limit: number; planName: string };

export async function charge(caller: McpCaller, target: Target, meters: Meters): Promise<Charge> {
  if (target.kind === "none") {
    const limit = PLANS.starter.limits.mcpCallsPerMinute;
    const ok = await meters.minute("starter", `person:${caller.userId}`);
    return ok ? { ok } : { ok, per: "minute", limit, planName: PLANS.starter.name };
  }
  const { plan, ownerId } = target.workspace;
  const { limits, name } = PLANS[plan];
  const binding = minutePlan(plan);
  if (!binding || !(await meters.minute(binding, `owner:${ownerId}`))) {
    return { ok: false, per: "minute", limit: limits.mcpCallsPerMinute, planName: name };
  }
  if (!(await meters.day(ownerId, limits.mcpCallsPerDay))) {
    return { ok: false, per: "day", limit: limits.mcpCallsPerDay, planName: name };
  }
  return { ok: true };
}

function minutePlan(plan: PlanKey): MinutePlan | null {
  return plan === "free" ? null : plan;
}

/** Seconds until a refused call may be tried again: the next minute, or the next UTC day. */
export function retryAfter(per: "minute" | "day", now: Date): number {
  if (per === "minute") return 60;
  const tomorrow = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  return Math.max(1, Math.ceil((tomorrow - now.getTime()) / 1000));
}

/** The UTC day a call counts in, as takeDailyCall stores it. */
export function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}
