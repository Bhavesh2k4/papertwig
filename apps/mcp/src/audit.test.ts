import type { ConnectionWorkspace } from "@papertwig/db/workspace";
import { afterEach, describe, expect, it, vi } from "vitest";
import { recorder } from "./audit.ts";

describe("recorder", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("logs a failed record with ids only, and does not throw", async () => {
    const lines: string[] = [];
    vi.spyOn(console, "warn").mockImplementation((line: string) => void lines.push(line));
    const record = recorder({
      db: async () => {
        throw new TypeError("connection refused");
      },
      caller: { userId: "u1", clientId: "https://claude.ai/c1" },
      now: () => new Date(),
      fields: { requestId: "req-1", tool: "publish_form" },
    });
    const workspace = { id: "ws-1" } as unknown as ConnectionWorkspace;
    await expect(record(workspace, "publish_form", { form: "f1", version: 2 })).resolves.toBe(
      undefined,
    );
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('"mcp.audit"');
    expect(lines[0]).toContain('"requestId":"req-1"');
    expect(lines[0]).toContain('"error":"TypeError"');
    expect(lines[0]).not.toContain("connection refused");
  });
});
