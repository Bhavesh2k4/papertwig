import type { PostGone, PostsGonePayload, SocialPlatform } from "@papertwig/core/testimonial-post";
import { and, asc, eq, inArray, isNotNull, lt } from "drizzle-orm";
import { type Db, insertResolvedOutbox } from "./outbox.ts";
import { project } from "./schema/project.ts";
import { testimonial } from "./schema/testimonial.ts";
import { queueProjectWalls } from "./wall-build.ts";

// The daily look at posts read from their platform (Phase 10; jobs post-check.ts asks
// Bluesky and X). Job code, not a tenant repository: each workspace comes from the stored row,
// never from input.

const CHECK_AFTER_MS = 24 * 3600_000;

export type PostToCheck = { id: string; url: string; version: string };

/** A platform's Verified posts, waiting or approved, not looked at for a day: the longest first. */
export async function postsToCheck(
  db: Db,
  platform: SocialPlatform,
  now: Date,
  limit: number,
): Promise<PostToCheck[]> {
  const rows = await db
    .select({ id: testimonial.id, url: testimonial.postUrl, version: testimonial.postVersion })
    .from(testimonial)
    .where(
      and(
        isNotNull(testimonial.postVersion),
        eq(testimonial.platform, platform),
        inArray(testimonial.status, ["pending", "approved"]),
        lt(testimonial.postCheckedAt, new Date(now.getTime() - CHECK_AFTER_MS)),
      ),
    )
    .orderBy(asc(testimonial.postCheckedAt), asc(testimonial.id))
    .limit(limit);
  return rows.flatMap(({ id, url, version }) => (url && version ? [{ id, url, version }] : []));
}

/**
 * Keeps what a check found, all or none. An approved post that went, or came back, has its
 * project's walls built again; one that went is also in an email to the owners, one a
 * project. The jobs' ids are returned, for the queue. A second run changes nothing.
 */
export async function savePostChecks(
  db: Db,
  key: CryptoKey,
  checks: readonly { id: string; gone: PostGone | null }[],
  now: Date,
): Promise<{ gone: number; back: number; jobIds: string[] }> {
  const found = new Map(checks.map((c) => [c.id, c.gone]));
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({
        id: testimonial.id,
        workspaceId: testimonial.workspaceId,
        projectId: testimonial.projectId,
        status: testimonial.status,
        before: testimonial.postGone,
      })
      .from(testimonial)
      .where(and(inArray(testimonial.id, [...found.keys()]), isNotNull(testimonial.postVersion)))
      .orderBy(asc(testimonial.id))
      .for("update");
    const total = { gone: 0, back: 0 };
    /** Approved posts whose place on the walls changed, by project; how many went. */
    const walls = new Map<string, { workspaceId: string; went: number }>();
    for (const row of rows) {
      const gone = found.get(row.id) ?? null;
      await tx
        .update(testimonial)
        .set({ postCheckedAt: now, postGone: gone })
        .where(eq(testimonial.id, row.id));
      if ((gone === null) === (row.before === null)) continue;
      total[gone ? "gone" : "back"] += 1;
      if (row.status !== "approved") continue;
      const wall = walls.get(row.projectId) ?? { workspaceId: row.workspaceId, went: 0 };
      if (gone) wall.went += 1;
      walls.set(row.projectId, wall);
    }
    const jobIds: string[] = [];
    for (const [projectId, { workspaceId, went }] of walls) {
      jobIds.push(...(await queueProjectWalls(tx, key, workspaceId, projectId)));
      if (went === 0) continue;
      const [its] = await tx
        .select({ project: project.name, slug: project.slug })
        .from(project)
        .where(and(eq(project.workspaceId, workspaceId), eq(project.id, projectId)));
      if (!its) continue;
      const payload: PostsGonePayload = { ...its, count: went };
      const job = await insertResolvedOutbox(
        workspaceId,
        tx,
        key,
        "testimonial.posts_gone",
        payload,
      );
      jobIds.push(job.id);
    }
    return { ...total, jobIds };
  });
}
