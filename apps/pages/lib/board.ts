import type { BoardSnapshot } from "@papertwig/core/feedback";
import { type HostSite, projectOfHost } from "./host.ts";

// Finds the feedback board a request is for (Phase 7 slice 1a; ARCHITECTURE.md, Feedback
// board). Its own file, with KV and the database passed in, so it is tested without Workers.
//
// 1. The host names the project.
// 2. The board comes from its KV copy (`board/<project slug>`): no Postgres query.
// 3. Only when there is no copy (never built, or KV not caught up yet) is it read from
//    Postgres, once, and a rebuild queued, so the next views read KV again.

export type BoardDeps = {
  readFromKv: (projectSlug: string) => Promise<unknown>;
  readFromDb: (projectSlug: string) => Promise<{ boardId: string; snapshot: BoardSnapshot } | null>;
  /** Queues a rebuild of the KV copy; never throws. */
  rebuild: (boardId: string) => Promise<void>;
};

export type LoadedBoard = {
  projectSlug: string;
  snapshot: BoardSnapshot;
  source: "kv" | "db";
};

export async function loadBoard(
  site: HostSite,
  host: string | null,
  deps: BoardDeps,
): Promise<LoadedBoard | null> {
  const projectSlug = host ? await projectOfHost(site, host) : null;
  if (!projectSlug) return null;
  const cached = await deps.readFromKv(projectSlug);
  if (isBoard(cached)) return { projectSlug, snapshot: cached, source: "kv" };
  const read = await deps.readFromDb(projectSlug);
  if (!read) return null;
  await deps.rebuild(read.boardId);
  return { projectSlug, snapshot: read.snapshot, source: "db" };
}

// A light shape check, not the full BoardSnapshot schema: only the jobs Worker writes the
// copy, from the database, and parsing up to 2,000 ideas with Zod on every view would cost
// CPU the Free plan does not have (as for forms, lib/live-form.ts). A copy of another
// version reads as missing, so a format change rebuilds itself.
function isBoard(value: unknown): value is BoardSnapshot {
  if (typeof value !== "object" || value === null) return false;
  const v = value as { v?: unknown; ideas?: unknown; categories?: unknown };
  return v.v === 1 && Array.isArray(v.ideas) && Array.isArray(v.categories);
}
