import { beforeEach, describe, expect, it, vi } from "vitest";

// withLazyDb (Phase 8b slice 2): the MCP Worker opens a connection only for requests that
// need one, and always closes the one it opened.

const made: { connect: ReturnType<typeof vi.fn>; end: ReturnType<typeof vi.fn> }[] = [];

vi.mock("pg", () => ({
  Client: class {
    connect = vi.fn(async () => {});
    end = vi.fn(async () => {});
    constructor() {
      made.push(this);
    }
  },
}));

const { withLazyDb } = await import("./db.ts");

const hyperdrive = { connectionString: "postgres://localhost/test" };

beforeEach(() => {
  made.length = 0;
});

describe("withLazyDb", () => {
  it("opens nothing when the database is never asked for", async () => {
    const waitUntil = vi.fn();
    expect(await withLazyDb(hyperdrive, waitUntil, async () => "done")).toBe("done");
    expect(made).toHaveLength(0);
    expect(waitUntil).not.toHaveBeenCalled();
  });

  it("opens one connection however often it is asked for, and closes it after", async () => {
    const waitUntil = vi.fn();
    await withLazyDb(hyperdrive, waitUntil, async (db) => {
      await Promise.all([db(), db()]);
      await db();
    });
    expect(made).toHaveLength(1);
    expect(made[0]?.connect).toHaveBeenCalledTimes(1);
    expect(made[0]?.end).toHaveBeenCalledTimes(1);
    expect(waitUntil).toHaveBeenCalledTimes(1);
  });

  it("closes it when the work fails too", async () => {
    const waitUntil = vi.fn();
    const failing = withLazyDb(hyperdrive, waitUntil, async (db) => {
      await db();
      throw new Error("boom");
    });
    await expect(failing).rejects.toThrow("boom");
    expect(made[0]?.end).toHaveBeenCalledTimes(1);
  });
});
