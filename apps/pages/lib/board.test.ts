import type { BoardSnapshot } from "@papertwig/core/feedback";
import { type PagesSite, parsePagesUrl } from "@papertwig/core/pages-url";
import { describe, expect, it, vi } from "vitest";
import { type BoardDeps, loadBoard } from "./board.ts";

const parsed = parsePagesUrl("https://{project}.papertwig.link");
if (!parsed) throw new Error("bad setting");
const site: PagesSite = parsed;

const snapshot: BoardSnapshot = {
  v: 2,
  state: "open",
  projectName: "Acme",
  allowNewIdeas: true,
  badge: true,
  categories: [],
  ideas: [],
  builtAt: "2026-12-18T00:00:00.000Z",
};

function deps(kv: unknown, db: { boardId: string; snapshot: BoardSnapshot } | null = null) {
  return {
    readFromKv: vi.fn(async () => kv),
    readFromDb: vi.fn(async () => db),
    rebuild: vi.fn(async () => {}),
  } satisfies BoardDeps;
}

describe("loadBoard", () => {
  it("reads the KV copy only, with no database query", async () => {
    const d = deps(snapshot);
    expect(await loadBoard(site, "acme.papertwig.link", d)).toEqual({
      projectSlug: "acme",
      snapshot,
      source: "kv",
    });
    expect(d.readFromKv).toHaveBeenCalledWith("acme");
    expect(d.readFromDb).not.toHaveBeenCalled();
    expect(d.rebuild).not.toHaveBeenCalled();
  });

  it("without a copy (or an old format), reads the database once and queues a rebuild", async () => {
    for (const kv of [null, { v: 0, ideas: [] }, { ...snapshot, v: 1 }]) {
      const d = deps(kv, { boardId: "b", snapshot });
      expect(await loadBoard(site, "acme.papertwig.link", d)).toMatchObject({ source: "db" });
      expect(d.readFromDb).toHaveBeenCalledTimes(1);
      expect(d.rebuild).toHaveBeenCalledWith("b");
    }
  });

  it("is null for a host that is no project, or a project with no board", async () => {
    const d = deps(null);
    expect(await loadBoard(site, "papertwig.link", d)).toBeNull();
    expect(await loadBoard(site, null, d)).toBeNull();
    expect(d.readFromKv).not.toHaveBeenCalled();
    expect(await loadBoard(site, "acme.papertwig.link", d)).toBeNull();
    expect(d.rebuild).not.toHaveBeenCalled();
  });
});
