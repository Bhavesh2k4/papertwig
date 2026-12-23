import { importSealKey } from "@papertwig/core";
import { connectionWorkspaceIds, tickedWorkspaces } from "@papertwig/db/mcp";
import type { Db } from "@papertwig/db/outbox";
import { type ConnectionWorkspace, connectionWorkspace } from "@papertwig/db/workspace";
import { type Authenticate, handle, type WorkerDeps } from "./worker.ts";

// For the MCP Worker's database tests (*.db.test.ts) only: tool calls through the whole
// Worker (the real SDK, lookups and repositories) with only the token check stood in, for
// the person and AI app that @papertwig/db/test-database's mcpTestDatabase made. (The
// database and its rows come from there: app code never imports the schema.)

export type WorkspaceId = ConnectionWorkspace["id"];

export type ToolAnswer = {
  status: number;
  isError: boolean;
  data: unknown;
  text: string;
  /** The WWW-Authenticate header of a refused request. */
  challenge?: string;
};

export type Caller = {
  /** A tool call; in workspace A unless `args` names another. */
  call: (name: string, args: Record<string, unknown>, scopes?: string[]) => Promise<ToolAnswer>;
  /** The names tools/list gives. */
  toolNames: () => Promise<string[]>;
  /** Every outbox job id the tools queued, in order (a stand-in for the queue binding). */
  queued: string[];
  /** The key the tools seal outbox rows with. */
  key: CryptoKey;
};

type Owner = { db: Db; userId: string; clientId: string; wsA: WorkspaceId };

/** A tool caller through the whole Worker, for the owner `mcpTestDatabase` made. */
export async function workerCaller(owner: Owner): Promise<Caller> {
  const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(3))));
  const queued: string[] = [];
  const { db, userId, clientId: CLIENT, wsA } = owner;
  const deps = (scopes: string[]): WorkerDeps => {
    const authenticate: Authenticate = (request, serve) =>
      serve(request, { userId, clientId: CLIENT, scopes });
    return {
      config: {
        issuer: "https://app.example.test/api/auth",
        resource: "https://mcp.example.test/mcp",
        on: true,
      },
      requestId: "req-tools",
      authenticate,
      lookups: () => ({
        workspace: (id) => connectionWorkspace(db, userId, CLIENT, id),
        tickedIds: () => connectionWorkspaceIds(db, userId, CLIENT),
        ticked: () => tickedWorkspaces(db, userId, CLIENT),
      }),
      meters: { minute: async () => true, day: async () => true },
      db: async () => db,
      outboxKey: async () => key,
      enqueue: async (jobIds) => {
        queued.push(...jobIds);
      },
    };
  };

  let rpcId = 0;
  const rpc = async (method: string, params: unknown, scopes: string[]) => {
    const res = await handle(
      new Request("https://mcp.example.test/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": "2025-06-18",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
      }),
      deps(scopes),
    );
    const raw = await res.text();
    // A 2025-era answer may come as one server-sent event.
    const line = raw.startsWith("{")
      ? raw
      : (raw.split("\n").find((l) => l.startsWith("data: ")) ?? "").slice(6);
    return { res, raw, line };
  };

  const call: Caller["call"] = async (name, args, scopes = ["read"]) => {
    const { res, raw, line } = await rpc(
      "tools/call",
      { name, arguments: { workspace: wsA, ...args } },
      scopes,
    );
    if (res.status !== 200) {
      const challenge = res.headers.get("www-authenticate") ?? "";
      return { status: res.status, isError: true, data: null, text: raw, challenge };
    }
    const body = JSON.parse(line) as {
      result?: { isError?: boolean; content: { text: string }[] };
    };
    const text = body.result?.content[0]?.text ?? "";
    const isError = body.result?.isError ?? false;
    return { status: 200, isError, data: isError ? null : JSON.parse(text), text };
  };

  const toolNames = async () => {
    const { line } = await rpc("tools/list", {}, ["read"]);
    const body = JSON.parse(line) as { result?: { tools: { name: string }[] } };
    return (body.result?.tools ?? []).map((t) => t.name);
  };

  return { call, toolNames, queued, key };
}
