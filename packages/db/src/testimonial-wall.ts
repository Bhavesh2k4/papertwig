import {
  WALL_CARDS_MAX,
  WALLS_PER_PROJECT,
  type WallChoice,
  type WallInput,
  type WallLayout,
  type WallPick,
} from "@papertwig/core/testimonial-wall";
import { and, asc, count, desc, eq, inArray, ne, or, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import type { Db, Tx } from "./outbox.ts";
import { project } from "./schema/project.ts";
import { testimonial, testimonialWall } from "./schema/testimonial.ts";
import type { WorkspaceId } from "./tenant.ts";
import { cardColumns, cardOf, queueWallSnapshots, queueWallsDelete } from "./wall-build.ts";
import { deleteWallStats } from "./wall-stats.ts";

// Tenant repository for testimonial walls (Phase 8 slice 7): the dashboard's list, settings,
// create, edit and delete. Every function takes the workspace id first; a wall or project of
// another workspace is "not found". Open to members, as the rest of Testimonials. Writes
// take the project's row lock, so the cap of WALLS_PER_PROJECT and the unique address are
// checked without a race. Each change queues the wall's rebuild in the same transaction (a
// move or a delete also removes the old copy); the job ids are returned, for the queue.

export type WallSummary = {
  id: string;
  name: string;
  slug: string;
  layout: WallLayout;
  theme: string;
};

export type Wall = WallSummary & {
  pick: WallPick;
  tags: string[];
  minRating: number | null;
  picked: string[];
  sites: string[];
};

export type WallChange =
  | { ok: true; id: string; jobIds: string[] }
  | { ok: false; error: "not_found" | "slug_taken" | "full" };

const summary = {
  id: testimonialWall.id,
  name: testimonialWall.name,
  slug: testimonialWall.slug,
  layout: testimonialWall.layout,
  theme: testimonialWall.theme,
};

/** Whether a wall chooses a testimonial (wall-build.ts wallCards), for a join of the two. */
const chosen = or(
  eq(testimonialWall.pick, "all"),
  and(eq(testimonialWall.pick, "hand"), sql`${testimonial.id} = any(${testimonialWall.picked})`),
  and(
    eq(testimonialWall.pick, "filter"),
    sql`(cardinality(${testimonialWall.tags}) = 0 or ${testimonial.tags} && ${testimonialWall.tags})`,
    sql`(${testimonialWall.minRating} is null or ${testimonial.rating} >= ${testimonialWall.minRating})`,
  ),
);

/**
 * The project's walls, oldest first, and how many testimonials each chooses (up to what a
 * wall shows); none for a project of another workspace.
 */
export async function listWalls(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
): Promise<(WallSummary & { cards: number })[]> {
  return db
    .select({
      ...summary,
      cards: sql<number>`least(count(${testimonial.id}), ${WALL_CARDS_MAX})::int`,
    })
    .from(testimonialWall)
    .leftJoin(
      testimonial,
      and(
        eq(testimonial.workspaceId, testimonialWall.workspaceId),
        eq(testimonial.projectId, testimonialWall.projectId),
        eq(testimonial.status, "approved"),
        chosen,
      ),
    )
    .where(
      and(eq(testimonialWall.workspaceId, workspaceId), eq(testimonialWall.projectId, projectId)),
    )
    .groupBy(testimonialWall.id)
    .orderBy(asc(testimonialWall.createdAt), asc(testimonialWall.id));
}

export async function getWall(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  wallId: string,
): Promise<Wall | null> {
  const [row] = await db
    .select({
      ...summary,
      pick: testimonialWall.pick,
      tags: testimonialWall.tags,
      minRating: testimonialWall.minRating,
      picked: testimonialWall.picked,
      sites: testimonialWall.sites,
    })
    .from(testimonialWall)
    .where(
      and(
        eq(testimonialWall.workspaceId, workspaceId),
        eq(testimonialWall.projectId, projectId),
        eq(testimonialWall.id, wallId),
      ),
    );
  return row ?? null;
}

/** How many of the newest approved testimonials a wall's editor has. */
export const WALL_CHOICES = 200;

/**
 * What a wall's editor draws and picks from: the project's newest approved testimonials, and
 * any older ones the saved wall shows. Newest first.
 */
export async function wallChoices(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  wallId: string,
): Promise<WallChoice[]> {
  const mine = and(
    eq(testimonial.workspaceId, workspaceId),
    eq(testimonial.projectId, projectId),
    eq(testimonial.status, "approved"),
  );
  const newestFirst = [desc(testimonial.createdAt), desc(testimonial.id)];
  const newest = db
    .select({ id: testimonial.id })
    .from(testimonial)
    .where(mine)
    .orderBy(...newestFirst)
    .limit(WALL_CHOICES);
  const onWall = db
    .select({ id: testimonial.id })
    .from(testimonialWall)
    .innerJoin(testimonial, and(mine, chosen))
    .where(
      and(
        eq(testimonialWall.workspaceId, workspaceId),
        eq(testimonialWall.projectId, projectId),
        eq(testimonialWall.id, wallId),
      ),
    )
    .orderBy(...newestFirst)
    .limit(WALL_CARDS_MAX);
  const rows = await db
    .select({ ...cardColumns, tags: testimonial.tags })
    .from(testimonial)
    .where(and(mine, or(inArray(testimonial.id, newest), inArray(testimonial.id, onWall))))
    .orderBy(...newestFirst);
  return rows.map((r) => ({ ...cardOf(r), tags: r.tags }));
}

/** The tags of the project's approved testimonials, the 100 most used, by name: for a filter. */
export async function approvedTags(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
): Promise<string[]> {
  const each = db
    .select({ tag: sql<string>`unnest(${testimonial.tags})`.as("tag") })
    .from(testimonial)
    .where(
      and(
        eq(testimonial.workspaceId, workspaceId),
        eq(testimonial.projectId, projectId),
        eq(testimonial.status, "approved"),
      ),
    )
    .as("each");
  const rows = await db
    .select({ tag: each.tag })
    .from(each)
    .groupBy(each.tag)
    .orderBy(desc(count()), asc(each.tag))
    .limit(100);
  return rows.map((r) => r.tag).sort();
}

/** The project's slug, with its row locked until the transaction ends; null if not ours. */
async function lockProject(
  tx: Tx,
  workspaceId: WorkspaceId,
  projectId: string,
): Promise<string | null> {
  const [row] = await tx
    .select({ slug: project.slug })
    .from(project)
    .where(and(eq(project.workspaceId, workspaceId), eq(project.id, projectId)))
    .for("no key update");
  return row?.slug ?? null;
}

async function slugTaken(
  tx: Tx,
  workspaceId: WorkspaceId,
  projectId: string,
  slug: string,
  except?: string,
): Promise<boolean> {
  const [row] = await tx
    .select({ id: testimonialWall.id })
    .from(testimonialWall)
    .where(
      and(
        eq(testimonialWall.workspaceId, workspaceId),
        eq(testimonialWall.projectId, projectId),
        eq(testimonialWall.slug, slug),
        except ? ne(testimonialWall.id, except) : undefined,
      ),
    );
  return row !== undefined;
}

export async function createWall(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  input: WallInput,
): Promise<WallChange> {
  return db.transaction(async (tx): Promise<WallChange> => {
    if ((await lockProject(tx, workspaceId, projectId)) === null) {
      return { ok: false, error: "not_found" };
    }
    const [walls] = await tx
      .select({ n: count() })
      .from(testimonialWall)
      .where(
        and(eq(testimonialWall.workspaceId, workspaceId), eq(testimonialWall.projectId, projectId)),
      );
    if ((walls?.n ?? 0) >= WALLS_PER_PROJECT) return { ok: false, error: "full" };
    if (await slugTaken(tx, workspaceId, projectId, input.slug)) {
      return { ok: false, error: "slug_taken" };
    }
    const id = uuidv7();
    await tx.insert(testimonialWall).values({ id, workspaceId, projectId, ...input });
    const jobIds = await queueWallSnapshots(tx, key, eq(testimonialWall.id, id), { force: true });
    return { ok: true, id, jobIds };
  });
}

/** Changes the wall's settings or its address; a new address removes the copy at the old one. */
export async function updateWall(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  wallId: string,
  input: Partial<WallInput>,
): Promise<WallChange> {
  return db.transaction(async (tx): Promise<WallChange> => {
    const projectSlug = await lockProject(tx, workspaceId, projectId);
    if (projectSlug === null) return { ok: false, error: "not_found" };
    const mine = and(
      eq(testimonialWall.workspaceId, workspaceId),
      eq(testimonialWall.projectId, projectId),
      eq(testimonialWall.id, wallId),
    );
    const [before] = await tx
      .select({ slug: testimonialWall.slug })
      .from(testimonialWall)
      .where(mine);
    if (!before) return { ok: false, error: "not_found" };
    const slug = input.slug ?? before.slug;
    if (await slugTaken(tx, workspaceId, projectId, slug, wallId)) {
      return { ok: false, error: "slug_taken" };
    }
    await tx.update(testimonialWall).set(input).where(mine);
    const jobIds = await queueWallSnapshots(tx, key, eq(testimonialWall.id, wallId), {
      force: true,
    });
    if (before.slug !== slug) {
      const moved = await queueWallsDelete(tx, key, workspaceId, {
        walls: [{ projectSlug, wallSlug: before.slug }],
      });
      if (moved) jobIds.push(moved);
    }
    return { ok: true, id: wallId, jobIds };
  });
}

/** Deletes the wall; its KV copy goes by a job, so its address stops showing it. */
export async function deleteWall(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  wallId: string,
): Promise<WallChange> {
  return db.transaction(async (tx): Promise<WallChange> => {
    const projectSlug = await lockProject(tx, workspaceId, projectId);
    if (projectSlug === null) return { ok: false, error: "not_found" };
    const [gone] = await tx
      .delete(testimonialWall)
      .where(
        and(
          eq(testimonialWall.workspaceId, workspaceId),
          eq(testimonialWall.projectId, projectId),
          eq(testimonialWall.id, wallId),
        ),
      )
      .returning({ slug: testimonialWall.slug });
    if (!gone) return { ok: false, error: "not_found" };
    await deleteWallStats(workspaceId, tx, [wallId]);
    const job = await queueWallsDelete(tx, key, workspaceId, {
      walls: [{ projectSlug, wallSlug: gone.slug }],
    });
    return { ok: true, id: wallId, jobIds: job ? [job] : [] };
  });
}
