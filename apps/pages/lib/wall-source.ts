import { queueWallRebuild, readWallOfSlugs } from "@papertwig/db/wall-build";
import { log } from "@papertwig/platform/log";
import { readWall } from "@papertwig/platform/snapshots";
import { enqueue, outboxKey, pagesSite, snapshots, withPagesDb } from "./server.ts";
import { type LoadedWall, loadWall } from "./wall.ts";

// The wall at this host and slug (Phase 8 slice 7), from its KV copy or, once, Postgres
// (lib/wall.ts), for the hosted page, the embed and the proxy's frame policy. A failed
// rebuild is logged and the page still shows; the next view tries again.
export function loadWallAt(host: string | null, wallSlug: string): Promise<LoadedWall | null> {
  return loadWall(pagesSite(), host, wallSlug, {
    readFromKv: (project, wall) => readWall(snapshots(), project, wall),
    readFromDb: (project, wall) => withPagesDb((db) => readWallOfSlugs(db, project, wall)),
    rebuild: async (wallId) => {
      try {
        const key = await outboxKey();
        const ids = await withPagesDb((db) => queueWallRebuild(db, key, wallId));
        for (const id of ids) await enqueue(id);
      } catch (err) {
        log.warn("wall.rebuild", { error: err instanceof Error ? err.name : "unknown" });
      }
    },
  });
}
