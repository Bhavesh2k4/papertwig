import type { WallSnapshot } from "@papertwig/core/testimonial-wall";
import { type HostSite, projectOfHost } from "./host.ts";

// Finds the testimonial wall a request is for (Phase 8 slice 7), as lib/board.ts finds the
// board. Its own file, with KV and the database passed in, so it is tested without Workers.
//
// 1. The host names the project; the path, the wall.
// 2. The wall comes from its KV copy (`wall/<project slug>/<wall slug>`): no Postgres query.
// 3. Only when there is no copy is it read from Postgres, once, and a rebuild queued.

export type WallDeps = {
  readFromKv: (projectSlug: string, wallSlug: string) => Promise<unknown>;
  readFromDb: (
    projectSlug: string,
    wallSlug: string,
  ) => Promise<{ wallId: string; snapshot: WallSnapshot } | null>;
  /** Queues a rebuild of the KV copy; never throws. */
  rebuild: (wallId: string) => Promise<void>;
};

export type LoadedWall = {
  projectSlug: string;
  wallSlug: string;
  snapshot: WallSnapshot;
  source: "kv" | "db";
};

/** Wall slugs are lower-case letters, digits and single hyphens; anything else is no wall. */
const WALL_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export async function loadWall(
  site: HostSite,
  host: string | null,
  wallSlug: string,
  deps: WallDeps,
): Promise<LoadedWall | null> {
  if (wallSlug.length > 40 || !WALL_SLUG.test(wallSlug)) return null;
  const projectSlug = host ? await projectOfHost(site, host) : null;
  if (!projectSlug) return null;
  const cached = await deps.readFromKv(projectSlug, wallSlug);
  if (isWall(cached)) return { projectSlug, wallSlug, snapshot: cached, source: "kv" };
  const read = await deps.readFromDb(projectSlug, wallSlug);
  if (!read) return null;
  await deps.rebuild(read.wallId);
  return { projectSlug, wallSlug, snapshot: read.snapshot, source: "db" };
}

// A light shape check, as for boards: only the jobs Worker writes the copy, from the
// database. A copy of another version reads as missing, so a format change rebuilds itself.
function isWall(value: unknown): value is WallSnapshot {
  if (typeof value !== "object" || value === null) return false;
  const v = value as { v?: unknown; cards?: unknown; sites?: unknown };
  return v.v === 1 && Array.isArray(v.cards) && Array.isArray(v.sites);
}
