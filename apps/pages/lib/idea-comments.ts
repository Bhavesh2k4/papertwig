import type { IdeaComments } from "@papertwig/core/comment";

// An idea's comments for its page (Phase 7 slice 4; ARCHITECTURE.md, Feedback board). Its
// own file, with KV and the database passed in, so it is tested without Workers. As for
// the board (lib/board.ts):
// 1. An idea the board's copy says has no comments shown reads nothing at all.
// 2. Else they come from the idea's KV copy (`comments/<project>/<idea>`): no Postgres query.
// 3. Only when that copy is missing are they read from Postgres, once, and the copy queued.

export type IdeaCommentsDeps = {
  readFromKv: (projectSlug: string, ideaId: string) => Promise<unknown>;
  readFromDb: (
    projectSlug: string,
    ideaId: string,
  ) => Promise<{ boardId: string; workspaceId: string; copy: IdeaComments } | null>;
  /** Queues the idea's copy; never throws. */
  rebuild: (found: { boardId: string; workspaceId: string }, ideaId: string) => Promise<void>;
};

export async function loadIdeaComments(
  projectSlug: string,
  idea: { id: string; comments?: number | undefined },
  deps: IdeaCommentsDeps,
): Promise<IdeaComments["comments"]> {
  if (!idea.comments) return [];
  const cached = await deps.readFromKv(projectSlug, idea.id);
  if (isIdeaComments(cached, idea.id)) return cached.comments;
  const read = await deps.readFromDb(projectSlug, idea.id);
  if (!read) return [];
  await deps.rebuild(read, idea.id);
  return read.copy.comments;
}

// A light shape check, as for the board (lib/board.ts): only the jobs Worker writes it.
function isIdeaComments(value: unknown, ideaId: string): value is IdeaComments {
  if (typeof value !== "object" || value === null) return false;
  const v = value as { v?: unknown; ideaId?: unknown; comments?: unknown };
  return v.v === 1 && v.ideaId === ideaId && Array.isArray(v.comments);
}
