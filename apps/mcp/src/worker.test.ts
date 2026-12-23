import type { PlanKey } from "@papertwig/core/plans";
import type { TickedWorkspace } from "@papertwig/db/mcp";
import type { ConnectionWorkspace } from "@papertwig/db/workspace";
import type { McpCaller } from "@papertwig/platform/mcp-token";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Meters } from "./calls.ts";
import { buildServer, type ServerFactory } from "./server.ts";
import { workspaceTool } from "./tool.ts";
import { type Authenticate, handle, type WorkerDeps } from "./worker.ts";

// The MCP Worker end to end through the real SDK, with a stand-in for the token check
// (packages/platform mcp-token.test.ts covers that) and for the database. `stub_read` is a
// workspace tool like the ones slices 3 to 5 add: it records every workspace it ran in.

const CONFIG = {
  issuer: "https://app.example.test/api/auth",
  resource: "https://mcp.example.test/mcp",
  on: true,
};
const CALLER: McpCaller = { userId: "user-1", clientId: "https://claude.ai/c", scopes: ["read"] };

function ws(id: string, plan: PlanKey = "starter"): ConnectionWorkspace {
  return {
    id: id as ConnectionWorkspace["id"],
    name: `Space ${id}`,
    role: "member",
    plan,
    ownerId: `owner-${id}`,
  };
}

type Setup = {
  /** Workspaces connectionWorkspace allows: ticked, still a member, owner on a paid plan. */
  allowed?: ConnectionWorkspace[];
  ticked?: TickedWorkspace[];
  minute?: boolean;
  day?: boolean;
  on?: boolean;
  scopes?: string[];
};

function setup(s: Setup = {}) {
  const ran: string[] = [];
  const authenticate = vi.fn<Authenticate>(async (request, serve) =>
    request.headers.get("authorization") === "Bearer good"
      ? serve(request, { ...CALLER, scopes: s.scopes ?? CALLER.scopes })
      : new Response("unauthorized", { status: 401 }),
  );
  const meters = {
    minute: vi.fn<Meters["minute"]>(async () => s.minute ?? true),
    day: vi.fn<Meters["day"]>(async () => s.day ?? true),
  };
  const allowed = s.allowed ?? [];
  const ticked =
    s.ticked ?? allowed.map((w) => ({ id: w.id, name: w.name, role: w.role, usable: true }));
  const server: ServerFactory = (ctx) => {
    const built = buildServer(ctx);
    workspaceTool(
      built,
      ctx,
      "stub_read",
      { title: "Stub", description: "Test tool.", scope: "read", readOnly: true, input: {} },
      async (workspace) => {
        ran.push(workspace.id);
        return { content: [{ type: "text", text: `ran in ${workspace.id}` }] };
      },
    );
    return built;
  };
  const deps: WorkerDeps = {
    config: { ...CONFIG, on: s.on ?? true },
    requestId: "req-1",
    authenticate,
    lookups: () => ({
      workspace: async (id) => allowed.find((w) => w.id === id) ?? null,
      tickedIds: async () => ticked.map((t) => t.id),
      ticked: async () => ticked,
    }),
    meters,
    // stub_read never reads the database (tools.db.test.ts covers the real tools).
    db: async () => {
      throw new Error("no database in this test");
    },
    outboxKey: async () => {
      throw new Error("no outbox in this test");
    },
    enqueue: async () => {},
    server,
    now: () => new Date("2026-12-23T12:00:00Z"),
  };
  return { deps, ran, meters, authenticate };
}

let rpcId = 0;
function rpc(method: string, params: unknown = {}, token: string | null = "good") {
  return new Request(CONFIG.resource, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
  });
}

const callTool = (name: string, args: Record<string, unknown> = {}) =>
  rpc("tools/call", { name, arguments: args });

// A 2025-era answer may come as one server-sent event.
async function json(res: Response): Promise<{ result?: ToolResult; error?: { message: string } }> {
  const text = await res.text();
  const data = text.startsWith("{")
    ? text
    : (text.split("\n").find((l) => l.startsWith("data: ")) ?? "").slice(6);
  return JSON.parse(data);
}
type ToolResult = { isError?: boolean; content: { type: string; text: string }[] };

async function toolText(res: Response) {
  const body = await json(res);
  return { isError: body.result?.isError ?? false, text: body.result?.content[0]?.text ?? "" };
}

afterEach(() => vi.restoreAllMocks());

describe("routes", () => {
  it("serves the protected-resource metadata without a token", async () => {
    const { deps, authenticate } = setup();
    const res = await handle(
      new Request("https://mcp.example.test/.well-known/oauth-protected-resource/mcp"),
      deps,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(await res.json()).toEqual({
      resource: CONFIG.resource,
      authorization_servers: [CONFIG.issuer],
      scopes_supported: ["read", "responses", "write", "publish", "offline_access"],
      bearer_methods_supported: ["header"],
      resource_name: "Papertwig",
    });
    expect(authenticate).not.toHaveBeenCalled();
  });

  it("answers 404 elsewhere and 405 to anything but POST on /mcp", async () => {
    const { deps } = setup();
    expect((await handle(new Request("https://mcp.example.test/"), deps)).status).toBe(404);
    const get = await handle(new Request(CONFIG.resource), deps);
    expect(get.status).toBe(405);
    expect(get.headers.get("allow")).toBe("POST");
  });

  it("checks the token before reading anything", async () => {
    const { deps, meters } = setup({ allowed: [ws("a")] });
    const res = await handle(rpc("tools/call", { name: "stub_read" }, null), deps);
    expect(res.status).toBe(401);
    expect(meters.minute).not.toHaveBeenCalled();
  });
});

describe("the off switch", () => {
  it("answers 503 to every request and checks no token", async () => {
    const { deps, authenticate, ran } = setup({ on: false, allowed: [ws("a")] });
    for (const req of [
      callTool("stub_read"),
      new Request("https://mcp.example.test/.well-known/oauth-protected-resource/mcp"),
    ]) {
      const res = await handle(req, deps);
      expect(res.status).toBe(503);
      expect(res.headers.get("retry-after")).toBe("300");
    }
    expect(authenticate).not.toHaveBeenCalled();
    expect(ran).toEqual([]);
  });
});

describe("list_workspaces", () => {
  it("lists the ticked workspaces, counted against the caller's minute only", async () => {
    const { deps, meters } = setup({ allowed: [ws("a"), ws("b")] });
    const out = await toolText(await handle(callTool("list_workspaces"), deps));
    expect(out.isError).toBe(false);
    expect(JSON.parse(out.text)).toEqual({
      workspaces: [
        { id: "a", name: "Space a", role: "member" },
        { id: "b", name: "Space b", role: "member" },
      ],
    });
    expect(meters.minute).toHaveBeenCalledWith("starter", "person:user-1");
    expect(meters.day).not.toHaveBeenCalled();
  });

  it("marks a workspace whose owner is on Free, and refuses when none is usable", async () => {
    const free = { id: "f", name: "Free one", role: "owner", usable: false };
    const usable = { id: "a", name: "Space a", role: "member", usable: true };
    const mixed = setup({ ticked: [usable, free] });
    const listed = JSON.parse(
      (await toolText(await handle(callTool("list_workspaces"), mixed.deps))).text,
    );
    expect(listed.workspaces[1]).toMatchObject({
      id: "f",
      unavailable: expect.stringMatching(/Starter or Pro/),
    });

    const onlyFree = setup({ ticked: [free] });
    const out = await toolText(await handle(callTool("list_workspaces"), onlyFree.deps));
    expect(out).toEqual({ isError: true, text: expect.stringMatching(/upgrade/) });
  });

  it("says how to tick one when none is ticked", async () => {
    const out = await toolText(await handle(callTool("list_workspaces"), setup().deps));
    expect(out).toEqual({ isError: true, text: expect.stringMatching(/Connected AI apps/) });
  });

  it("is not reached without the read scope", async () => {
    const { deps } = setup({ allowed: [ws("a")], scopes: ["offline_access"] });
    const res = await handle(callTool("list_workspaces"), deps);
    expect(res.status).toBe(403);
    expect(res.headers.get("www-authenticate")).toContain('scope="read"');
  });
});

// Acceptance (phase file, slice 2): a connection never reads or changes a workspace that
// is not ticked, that the person left, or whose owner is on Free. All three are the same
// answer from connectionWorkspace (null; packages/db mcp.db.test.ts proves each), so here
// a workspace it doesn't allow stands for all of them. Each tool adds itself to this table.
describe.each(["stub_read"])("workspace tool %s", (tool) => {
  it("runs in a named workspace the connection may act in", async () => {
    const { deps, ran, meters } = setup({ allowed: [ws("a", "pro"), ws("b")] });
    const out = await toolText(await handle(callTool(tool, { workspace: "a" }), deps));
    expect(out).toEqual({ isError: false, text: "ran in a" });
    expect(ran).toEqual(["a"]);
    expect(meters.minute).toHaveBeenCalledWith("pro", "owner:owner-a");
    expect(meters.day).toHaveBeenCalledWith("owner-a", 5_000);
  });

  it("runs in the only ticked workspace when none is named", async () => {
    const { deps, ran } = setup({ allowed: [ws("a")] });
    expect((await toolText(await handle(callTool(tool), deps))).text).toBe("ran in a");
    expect(ran).toEqual(["a"]);
  });

  it("never runs in a workspace it may not reach (not ticked, left, owner on Free)", async () => {
    const { deps, ran, meters } = setup({ allowed: [ws("a")] });
    const out = await toolText(await handle(callTool(tool, { workspace: "other" }), deps));
    expect(out).toEqual({
      isError: true,
      text: expect.stringMatching(/can't reach that workspace/),
    });
    expect(ran).toEqual([]);
    expect(meters.minute).toHaveBeenCalledWith("starter", "person:user-1");
    expect(meters.day).not.toHaveBeenCalled();
  });

  it("never runs when its only ticked workspace is no longer allowed", async () => {
    const ticked = [{ id: "a", name: "Space a", role: "member", usable: false }];
    const { deps, ran } = setup({ allowed: [], ticked });
    expect((await toolText(await handle(callTool(tool), deps))).isError).toBe(true);
    expect(ran).toEqual([]);
  });

  it("asks which workspace when several are ticked and none is named", async () => {
    const { deps, ran } = setup({ allowed: [ws("a"), ws("b")] });
    const out = await toolText(await handle(callTool(tool), deps));
    expect(out).toEqual({ isError: true, text: expect.stringMatching(/Name a workspace/) });
    expect(ran).toEqual([]);
  });

  it.each([
    ["a minute", { minute: false }, "60"],
    ["a day", { day: false }, "43200"],
  ])("answers 429 over %s and runs nothing", async (_, over, retry) => {
    const { deps, ran } = setup({ allowed: [ws("a")], ...over });
    const res = await handle(callTool(tool, { workspace: "a" }), deps);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe(retry);
    expect((await json(res)).error?.message).toMatch(/^Too many calls: Starter allows/);
    expect(ran).toEqual([]);
  });
});

describe("what is counted", () => {
  it("counts tool calls only", async () => {
    const { deps, meters } = setup({ allowed: [ws("a")] });
    const res = await handle(rpc("tools/list"), deps);
    expect(res.status).toBe(200);
    expect((await res.text()).includes("stub_read")).toBe(true);
    expect(meters.minute).not.toHaveBeenCalled();
  });

  it("refuses a batch, so no call slips past the limits inside one", async () => {
    const { deps, ran, meters } = setup({ allowed: [ws("a")] });
    const req = new Request(CONFIG.resource, {
      method: "POST",
      headers: { authorization: "Bearer good", "content-type": "application/json" },
      body: JSON.stringify([
        { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "stub_read" } },
      ]),
    });
    expect((await handle(req, deps)).status).toBe(400);
    expect(ran).toEqual([]);
    expect(meters.minute).not.toHaveBeenCalled();
  });

  it("refuses a body over 64 KB before reading it all", async () => {
    const { deps, ran } = setup({ allowed: [ws("a")] });
    const big = callTool("stub_read", { workspace: "a", pad: "x".repeat(70_000) });
    expect((await handle(big, deps)).status).toBe(413);
    expect(ran).toEqual([]);
  });
});

describe("logs", () => {
  it("carry ids, the tool and the status, never arguments or tokens", async () => {
    const lines: string[] = [];
    for (const level of ["log", "warn", "error"] as const) {
      vi.spyOn(console, level).mockImplementation((line: string) => void lines.push(line));
    }
    const { deps } = setup({ allowed: [ws("a")] });
    await handle(callTool("stub_read", { workspace: "a", note: "secret@example.com" }), deps);
    const logged = lines.join("\n");
    expect(logged).toContain('"tool":"stub_read"');
    expect(logged).toContain('"workspaceId":"a"');
    expect(logged).not.toContain("secret@example.com");
    expect(logged).not.toContain("Bearer");
  });
});

describe("what the AI app says about itself (exit gate)", () => {
  const logged = async (req: Request) => {
    const lines: string[] = [];
    vi.spyOn(console, "log").mockImplementation((line: string) => void lines.push(line));
    const { deps } = setup({ allowed: [ws("a")] });
    await handle(req, deps);
    return lines.find((l) => l.includes('"mcp.request"')) ?? "";
  };

  it("logs a 2025-era app's name, version, protocol and elicitation from initialize", async () => {
    const line = await logged(
      rpc("initialize", {
        protocolVersion: "2025-06-18",
        clientInfo: { name: "claude-ai\u0007", version: "0.1.0", title: "secret@example.com" },
        capabilities: { elicitation: {}, roots: {} },
      }),
    );
    expect(line).toContain('"client":"claude-ai"');
    expect(line).toContain('"clientVersion":"0.1.0"');
    expect(line).toContain('"protocol":"2025-06-18"');
    expect(line).toContain('"elicitation":true');
    expect(line).not.toContain("secret@example.com");
  });

  it("reads a 2026-07-28 request's _meta, and says no elicitation when not declared", async () => {
    const req = modern("tools/list");
    const line = await logged(req);
    expect(line).toContain('"protocol":"2026-07-28"');
    expect(line).toContain('"elicitation":false');
  });

  it("adds nothing for a 2025-era call after initialize", async () => {
    const line = await logged(callTool("stub_read", { workspace: "a" }));
    expect(line).not.toContain('"client"');
    expect(line).not.toContain('"elicitation"');
  });
});

// The 2026-07-28 protocol: each request carries its version and the client's capabilities
// in params._meta, and names its method (and tool) in headers.
function modern(method: string, params: Record<string, unknown> = {}, name?: string) {
  return new Request(CONFIG.resource, {
    method: "POST",
    headers: {
      authorization: "Bearer good",
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2026-07-28",
      "mcp-method": method,
      ...(name ? { "mcp-name": name } : {}),
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: ++rpcId,
      method,
      params: {
        ...params,
        _meta: {
          "io.modelcontextprotocol/protocolVersion": "2026-07-28",
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    }),
  });
}

describe("the 2026-07-28 protocol", () => {
  it("runs a workspace tool the same way", async () => {
    const { deps, ran, meters } = setup({ allowed: [ws("a")] });
    const req = modern(
      "tools/call",
      { name: "stub_read", arguments: { workspace: "a" } },
      "stub_read",
    );
    const res = await handle(req, deps);
    expect(res.status).toBe(200);
    expect(await toolText(res)).toEqual({ isError: false, text: "ran in a" });
    expect(ran).toEqual(["a"]);
    expect(meters.day).toHaveBeenCalledWith("owner-a", 1_000);
  });

  it("refuses subscriptions/listen at once: our tool list never changes", async () => {
    const { deps, meters } = setup({ allowed: [ws("a")] });
    const res = await handle(modern("subscriptions/listen", { notifications: {} }), deps);
    const text = await res.text();
    expect(text).toMatch(/Subscription limit reached/);
    expect(meters.minute).not.toHaveBeenCalled();
  });
});
