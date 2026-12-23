import type { SocialPlatform } from "@papertwig/core/testimonial-post";
import {
  WALLS_PER_PROJECT,
  type WallInput,
  type WallLayout,
  type WallPick,
} from "@papertwig/core/testimonial-wall";
import { and, asc, count, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import type { Db, Tx } from "./outbox.ts";
import { project } from "./schema/project.ts";
import { testimonial, testimonialWall } from "./schema/testimonial.ts";
import type { WorkspaceId } from "./tenant.ts";
import { queueWallSnapshots, queueWallsDelete } from "./wall-build.ts";
import { deleteWallStats } from "./wall-stats.ts";

// Tenant repository for testimonial walls (Phase 8 slice 7): the dashboard's list, settings,
// create, edit and delete. Every function takes the workspace id first; a wall or project of
// another workspace is "not found". Open to members, as the rest of Testimonials. Writes
// take the project's row lock, so the cap of WALLS_PER_PROJECT and the unique address are
// checked without a race. Each change queues the wall's rebuild in the same transaction (a
// move or a delete also removes the old copy); the job ids are returned, for the queue.

export type WallSummary = { id: string; name: string; slug: string; layout: WallLayout };

export type Wall = WallSummary & {
  pick: WallPick;
  tags: string[];
  minRating: number | null;
  picked: string[];
  theme: string;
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
};

/** The project's walls, oldest first; none for a project of another workspace. */
export async function listWalls(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
): Promise<WallSummary[]> {
  return db
    .select(summary)
    .from(testimonialWall)
    .where(
      and(eq(testimonialWall.workspaceId, workspaceId), eq(testimonialWall.projectId, projectId)),
    )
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
      theme: testimonialWall.theme,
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

export type WallChoice = {
  id: string;
  name: string;
  text: string;
  rating: number | null;
  platform: SocialPlatform | null;
};

/** How many approved testimonials the hand-pick list offers, newest first. */
export const WALL_CHOICES = 200;

/**
 * What a wall can pick by hand: the project's newest approved testimonials, and any of
 * `picked` that are approved but older.
 */
export async function wallChoices(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  picked: readonly string[] = [],
): Promise<WallChoice[]> {
  const mine = and(
    eq(testimonial.workspaceId, workspaceId),
    eq(testimonial.projectId, projectId),
    eq(testimonial.status, "approved"),
  );
  const columns = {
    id: testimonial.id,
    name: testimonial.authorName,
    text: testimonial.text,
    rating: testimonial.rating,
    platform: testimonial.platform,
  };
  const newest = await db
    .select(columns)
    .from(testimonial)
    .where(mine)
    .orderBy(desc(testimonial.createdAt), desc(testimonial.id))
    .limit(WALL_CHOICES);
  const shown = new Set(newest.map((c) => c.id));
  const missing = picked.filter((id) => !shown.has(id));
  const older =
    missing.length > 0
      ? await db
          .select(columns)
          .from(testimonial)
          .where(and(mine, inArray(testimonial.id, missing)))
      : [];
  return [...newest, ...older];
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

const values = (input: WallInput) => ({
  name: input.name,
  slug: input.slug,
  layout: input.layout,
  pick: input.pick,
  tags: input.tags,
  minRating: input.minRating,
  picked: input.picked,
  theme: input.theme,
  sites: input.sites,
});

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
    await tx.insert(testimonialWall).values({ id, workspaceId, projectId, ...values(input) });
    const jobIds = await queueWallSnapshots(tx, key, eq(testimonialWall.id, id), { force: true });
    return { ok: true, id, jobIds };
  });
}

/** Saves the wall's settings; a new address also removes the copy at the old one. */
export async function updateWall(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  wallId: string,
  input: WallInput,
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
    if (await slugTaken(tx, workspaceId, projectId, input.slug, wallId)) {
      return { ok: false, error: "slug_taken" };
    }
    await tx.update(testimonialWall).set(values(input)).where(mine);
    const jobIds = await queueWallSnapshots(tx, key, eq(testimonialWall.id, wallId), {
      force: true,
    });
    if (before.slug !== input.slug) {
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
