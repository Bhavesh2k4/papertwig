import type { CallToolResult } from "@modelcontextprotocol/server";
import { issueConfirmation, useConfirmation } from "@papertwig/db/mcp-confirm";
import type { ConnectionWorkspace } from "@papertwig/db/workspace";
import * as z from "zod";
import { refusal, result, type ToolContext } from "./tool.ts";

// The publish tools' confirmation (Phase 8b slice 5): a first call returns a preview and a
// code; nothing changes until a second call sends the same arguments with the code. The
// code is 32 random bytes; only its SHA-256 is stored (db mcp-confirm.ts), bound to the
// person, the AI app, the workspace, the tool and a hash of the arguments, for 10 minutes,
// once. The server can't tell whether a person agreed: the tool descriptions ask the AI app
// to show the preview and ask, and slice 6's audit records what was done.

export const CONFIRM_TTL_MS = 10 * 60 * 1000;

export const ConfirmArg = z
  .string()
  .min(20)
  .max(100)
  .optional()
  .describe("Leave out at first. The code from the preview, once the person has agreed.");

/** How every publish tool's description ends. */
export const TWO_STEPS =
  "Two steps: call it without `confirm` to get a preview and a code; show the preview to the person and ask them; only if they agree, call it again with the same arguments and `confirm` set to the code (it works once, for 10 minutes).";

const bytesToHex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");

async function sha256(text: string): Promise<string> {
  return bytesToHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

/** JSON with object keys sorted, so the same arguments always hash the same. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** The arguments a code is bound to: all but the code itself. */
const argsHash = (args: Record<string, unknown>) => {
  const { confirm: _code, ...rest } = args;
  return sha256(canonical(rest));
};

function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

/** The first step: stores a new code's hash and returns the preview with the code. */
export async function askToConfirm(
  ctx: ToolContext,
  workspace: ConnectionWorkspace,
  tool: string,
  args: Record<string, unknown>,
  preview: Record<string, unknown>,
): Promise<CallToolResult> {
  const code = newCode();
  const now = ctx.now();
  const expiresAt = new Date(now.getTime() + CONFIRM_TTL_MS);
  await issueConfirmation(workspace.id, await ctx.db(), {
    ...ctx.caller,
    tool,
    argsHash: await argsHash(args),
    tokenHash: await sha256(code),
    expiresAt,
    now,
  });
  return result({
    preview,
    confirm: code,
    expiresAt: expiresAt.toISOString(),
    next: `Nothing has changed yet. Show this preview to the person and ask whether to go ahead. Only if they agree, call ${tool} again with the same arguments and \`confirm\` set to this code.`,
  });
}

/** The second step: spends the code; false when it doesn't match, expired or was used. */
export async function spendConfirmation(
  ctx: ToolContext,
  workspace: ConnectionWorkspace,
  tool: string,
  args: Record<string, unknown> & { confirm: string },
): Promise<boolean> {
  return useConfirmation(workspace.id, await ctx.db(), {
    ...ctx.caller,
    tool,
    argsHash: await argsHash(args),
    tokenHash: await sha256(args.confirm),
    now: ctx.now(),
  });
}

export const BAD_CODE = refusal(
  "That confirmation code doesn't work: it has expired, was used already, or was for other arguments. Nothing changed. Call the tool again without `confirm` for a new preview.",
);
