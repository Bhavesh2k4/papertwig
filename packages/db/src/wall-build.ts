import { isLocked } from "@papertwig/core";
import { PLANS } from "@papertwig/core/plans";
import { videoOf } from "@papertwig/core/testimonial-video";
import { WALL_CARDS_MAX, type WallCard, type WallSnapshot } from "@papertwig/core/testimonial-wall";
import { and, arrayOverlaps, desc, eq, gte, inArray, isNull, type SQL, sql } from "drizzle-orm";
import { inAccountOf } from "./account.ts";
import { type Db, insertResolvedOutbox, type Tx } from "./outbox.ts";
import { olderProjects } from "./project-order.ts";
import { member } from "./schema/auth.ts";
import { project } from "./schema/project.ts";
import { testimonial, testimonialWall } from "./schema/testimonial.ts";
import { workspacePlan } from "./workspace.ts";

// Testimonial walls' public copies (Phase 8 slice 7; ARCHITECTURE.md, Testimonials): built
// from the database by the jobs Worker's wall.snapshot job, which writes them to KV, and
// read here by the pages Worker when a copy is missing. Also the queueing of those jobs,
// for the owner's changes (walls and testimonials), deletes and billing. Not a tenant
// repository: the wall comes from the outbox row, the host's project and the path, or the
// caller's own resolved workspace; never from request input (AGENTS.md).

/** A waiting `wall.snapshot` job older than this is taken as lost, and another is added. */
const QUEUED_FOR = "10 minutes";

/**
 * Adds a `wall.snapshot` job for each wall `where` picks that has none waiting, and marks
 * it as waiting; the job ids to enqueue. `force` adds one even then, so an owner's change
 * shows at once (as for boards, db public-board.ts).
 */
export async function queueWallSnapshots(
  tx: Tx,
  key: CryptoKey,
  where: SQL,
  options: { force?: boolean } = {},
): Promise<string[]> {
  const rows = await tx
    .update(testimonialWall)
    .set({ snapshotQueuedAt: sql`now()` })
    .where(
      options.force
        ? where
        : and(
            where,
            sql`(${testimonialWall.snapshotQueuedAt} is null or ${testimonialWall.snapshotQueuedAt} < now() - interval '${sql.raw(QUEUED_FOR)}')`,
          ),
    )
    .returning({ id: testimonialWall.id, workspaceId: testimonialWall.workspaceId });
  const ids: string[] = [];
  for (const row of rows) {
    const job = await insertResolvedOutbox(row.workspaceId, tx, key, "wall.snapshot", {
      wallId: row.id,
    });
    ids.push(job.id);
  }
  return ids;
}

/**
 * After the owner changed what may be public among a project's testimonials (approved,
 * rejected, deleted or tagged): rebuilds every wall of the project, at once.
 * `workspaceId` is the caller's resolved workspace.
 */
export function queueProjectWalls(
  tx: Tx,
  key: CryptoKey,
  workspaceId: string,
  projectId: string,
): Promise<string[]> {
  const where = and(
    eq(testimonialWall.workspaceId, workspaceId),
    eq(testimonialWall.projectId, projectId),
  );
  return queueWallSnapshots(tx, key, where ?? sql`false`, { force: true });
}

/** The pages Worker found no KV copy: a rebuild, unless one is waiting already. */
export function queueWallRebuild(db: Db, key: CryptoKey, wallId: string): Promise<string[]> {
  return db.transaction((tx) => queueWallSnapshots(tx, key, eq(testimonialWall.id, wallId)));
}

/**
 * After a change that can lock or unlock projects or change the badge (a plan saved, a
 * project or workspace deleted): rebuilds every wall of the account, as for boards.
 */
export function queueAccountWalls(
  tx: Tx,
  key: CryptoKey,
  account: { userId: string } | { workspaceId: string },
): Promise<string[]> {
  const where =
    "userId" in account
      ? inArray(
          testimonialWall.workspaceId,
          tx
            .select({ id: member.organizationId })
            .from(member)
            .where(and(eq(member.userId, account.userId), eq(member.role, "owner"))),
        )
      : inAccountOf(testimonialWall.workspaceId, account.workspaceId);
  return queueWallSnapshots(tx, key, where);
}

/**
 * A `wall.delete` job for walls deleted or moved (`walls`) and for every wall of projects
 * deleted (`projectSlugs`); null when there is nothing to delete.
 */
export async function queueWallsDelete(
  tx: Tx,
  key: CryptoKey,
  workspaceId: string,
  target: { walls?: { projectSlug: string; wallSlug: string }[]; projectSlugs?: string[] },
): Promise<string | null> {
  const walls = target.walls ?? [];
  const projectSlugs = target.projectSlugs ?? [];
  if (walls.length + projectSlugs.length === 0) return null;
  const job = await insertResolvedOutbox(workspaceId, tx, key, "wall.delete", {
    walls,
    projectSlugs,
  });
  return job.id;
}

/** The slugs of the projects `where` picks that have walls, for their `wall.delete` job. */
export async function projectsWithWalls(tx: Tx, where: SQL): Promise<string[]> {
  const rows = await tx
    .selectDistinct({ slug: project.slug })
    .from(testimonialWall)
    .innerJoin(
      project,
      and(
        eq(project.workspaceId, testimonialWall.workspaceId),
        eq(project.id, testimonialWall.projectId),
      ),
    )
    .where(where);
  return rows.map((r) => r.slug);
}

export type BuiltWall = {
  wallId: string;
  workspaceId: string;
  projectSlug: string;
  wallSlug: string;
  snapshot: WallSnapshot;
};

/**
 * For the wall.snapshot job: clears the wall's waiting mark first, so a change that commits
 * while the copy is built queues another job, then reads the wall. The row stays locked
 * until the job's transaction commits, after the KV write, so a delete or a move waits for
 * it and its own job runs after. Null when the wall is gone.
 */
export async function takeWallForSnapshot(tx: Tx, wallId: string): Promise<BuiltWall | null> {
  const [taken] = await tx
    .update(testimonialWall)
    .set({ snapshotQueuedAt: null })
    .where(eq(testimonialWall.id, wallId))
    .returning({ id: testimonialWall.id });
  if (!taken) return null;
  return buildWall(tx, eq(testimonialWall.id, wallId));
}

/** The wall at `wallSlug` of the project at `projectSlug`, read from the database. */
export function readWallOfSlugs(
  db: Db,
  projectSlug: string,
  wallSlug: string,
): Promise<BuiltWall | null> {
  return buildWall(db, and(eq(project.slug, projectSlug), eq(testimonialWall.slug, wallSlug)));
}

async function buildWall(db: Db | Tx, where: SQL | undefined): Promise<BuiltWall | null> {
  const [wall] = await db
    .select({
      id: testimonialWall.id,
      workspaceId: testimonialWall.workspaceId,
      projectId: testimonialWall.projectId,
      name: testimonialWall.name,
      slug: testimonialWall.slug,
      layout: testimonialWall.layout,
      pick: testimonialWall.pick,
      tags: testimonialWall.tags,
      minRating: testimonialWall.minRating,
      picked: testimonialWall.picked,
      theme: testimonialWall.theme,
      sites: testimonialWall.sites,
      projectName: project.name,
      projectSlug: project.slug,
      olderProjects,
    })
    .from(testimonialWall)
    .innerJoin(
      project,
      and(
        eq(project.workspaceId, testimonialWall.workspaceId),
        eq(project.id, testimonialWall.projectId),
      ),
    )
    .where(where);
  if (!wall) return null;
  const plan = PLANS[await workspacePlan(db, wall.workspaceId)];
  const locked = isLocked(wall.olderProjects, plan.limits.projects);
  const cards = locked ? [] : await wallCards(db, wall);
  return {
    wallId: wall.id,
    workspaceId: wall.workspaceId,
    projectSlug: wall.projectSlug,
    wallSlug: wall.slug,
    snapshot: {
      v: 2,
      wallId: wall.id,
      workspaceId: wall.workspaceId,
      projectId: wall.projectId,
      state: locked ? "locked" : "open",
      projectName: wall.projectName,
      name: wall.name,
      layout: wall.layout,
      theme: wall.theme,
      badge: !plan.badgeRemovable,
      sites: wall.sites,
      cards,
    },
  };
}

/** What may be on a wall: approved and, for a post we read, still there as it was. */
export const showable = and(eq(testimonial.status, "approved"), isNull(testimonial.postGone));

/** What a card is made of, and that row as the card. Also the dashboard's (testimonial-wall.ts). */
export const cardColumns = {
  id: testimonial.id,
  text: testimonial.text,
  rating: testimonial.rating,
  name: testimonial.authorName,
  role: testimonial.authorRole,
  handle: testimonial.authorHandle,
  avatarType: testimonial.avatarType,
  platform: testimonial.platform,
  postUrl: testimonial.postUrl,
  postedOn: testimonial.postedOn,
  postVersion: testimonial.postVersion,
  postCardHeight: testimonial.postCardHeight,
  purchase: testimonial.purchase,
  authorEmail: testimonial.authorEmail,
  videoProvider: testimonial.videoProvider,
  videoId: testimonial.videoId,
};
type CardRow = Pick<
  typeof testimonial.$inferSelect,
  Exclude<keyof typeof cardColumns, "name" | "role" | "handle">
> & {
  name: string;
  role: string | null;
  handle: string | null;
};
export const cardOf = (r: CardRow): WallCard => ({
  id: r.id,
  text: r.text,
  rating: r.rating,
  name: r.name,
  role: r.role,
  handle: r.handle,
  avatar: r.avatarType,
  post:
    r.platform && r.postUrl && r.postedOn
      ? {
          platform: r.platform,
          url: r.postUrl,
          postedOn: r.postedOn,
          verified: r.postVersion !== null,
          cardHeight: r.postCardHeight,
        }
      : null,
  video: videoOf(r.videoProvider, r.videoId),
  purchased: r.purchase === "paid",
  emailProved: r.authorEmail !== null,
});

type WallPicks = {
  workspaceId: string;
  projectId: string;
  layout: WallSnapshot["layout"];
  pick: "all" | "filter" | "hand";
  tags: string[];
  minRating: number | null;
  picked: string[];
};

/** The wall's choice among the project's testimonials that may be shown, newest first (core wallShows). */
async function wallCards(db: Db | Tx, wall: WallPicks): Promise<WallCard[]> {
  const chosen: (SQL | undefined)[] = [];
  if (wall.pick === "hand") {
    if (wall.picked.length === 0) return [];
    chosen.push(inArray(testimonial.id, wall.picked));
  } else if (wall.pick === "filter") {
    if (wall.tags.length > 0) chosen.push(arrayOverlaps(testimonial.tags, wall.tags));
    // A social post has no rating, so a minimum leaves posts out.
    if (wall.minRating !== null) chosen.push(gte(testimonial.rating, wall.minRating));
  }
  const rows = await db
    .select(cardColumns)
    .from(testimonial)
    .where(
      and(
        eq(testimonial.workspaceId, wall.workspaceId),
        eq(testimonial.projectId, wall.projectId),
        showable,
        ...chosen,
      ),
    )
    .orderBy(desc(testimonial.createdAt), desc(testimonial.id))
    .limit(wall.layout === "single" ? 1 : WALL_CARDS_MAX);
  return rows.map(cardOf);
}
