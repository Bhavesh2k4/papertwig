import { describe, expect, it, vi } from "vitest";
import { type IdeaCommentsDeps, loadIdeaComments } from "./idea-comments.ts";

const ID = "0193a9f2-7b1c-7c3e-9a4b-1234567890ab";
const comment = { id: "c1", author: null, body: "Yes please", createdAt: "2026-12-22T00:00:00Z" };
const copy = { v: 1 as const, ideaId: ID, comments: [comment], builtAt: "2026-12-22T00:00:00Z" };

function deps(over: Partial<IdeaCommentsDeps> = {}) {
  return {
    readFromKv: vi.fn<IdeaCommentsDeps["readFromKv"]>(async () => copy),
    readFromDb: vi.fn<IdeaCommentsDeps["readFromDb"]>(async () => ({
      boardId: "b",
      workspaceId: "w",
      copy,
    })),
    rebuild: vi.fn<IdeaCommentsDeps["rebuild"]>(async () => {}),
    ...over,
  };
}

describe("loadIdeaComments", () => {
  it("reads nothing for an idea with no comments shown", async () => {
    const d = deps();
    expect(await loadIdeaComments("acme", { id: ID }, d)).toEqual([]);
    expect(d.readFromKv).not.toHaveBeenCalled();
    expect(d.readFromDb).not.toHaveBeenCalled();
  });

  it("reads the KV copy, not the database", async () => {
    const d = deps();
    expect(await loadIdeaComments("acme", { id: ID, comments: 1 }, d)).toEqual([comment]);
    expect(d.readFromKv).toHaveBeenCalledWith("acme", ID);
    expect(d.readFromDb).not.toHaveBeenCalled();
  });

  it("reads the database once and queues the copy when it is missing or another idea's", async () => {
    for (const cached of [null, { ...copy, ideaId: "other" }, { ...copy, v: 2 }]) {
      const d = deps({ readFromKv: vi.fn(async () => cached) });
      expect(await loadIdeaComments("acme", { id: ID, comments: 1 }, d)).toEqual([comment]);
      expect(d.rebuild).toHaveBeenCalledWith({ boardId: "b", workspaceId: "w", copy }, ID);
    }
    const gone = deps({ readFromKv: vi.fn(async () => null), readFromDb: vi.fn(async () => null) });
    expect(await loadIdeaComments("acme", { id: ID, comments: 1 }, gone)).toEqual([]);
    expect(gone.rebuild).not.toHaveBeenCalled();
  });
});
