import type { TestimonialStatus } from "@papertwig/core/testimonial";
import { TAGS_MAX } from "@papertwig/core/testimonial-organise";
import { and, arrayContains, count, eq, inArray, ne, not, sql } from "drizzle-orm";
import { type Db, insertOutbox } from "./outbox.ts";
import { testimonial } from "./schema/testimonial.ts";
import type { WorkspaceId } from "./tenant.ts";
import { queueProjectWalls } from "./wall-build.ts";

// Tenant repository for Dandelion Testimonials' approval queue (Phase 8 slice 3) and tags
// (slice 4). Every function takes the workspace id first; testimonials of another project
// or workspace are left alone. Approve, reject and tag are open to members; delete is the
// owner's (the action checks canManageWorkspace). Tags come cleaned and checked (core
// testimonial-organise.ts).
//
// Slice 7: a change that can alter what a wall shows queues a rebuild of the project's walls
// in the same transaction (db wall-build.ts); its job ids are returned, for the queue.

/**
 * Approves or rejects the project's testimonials among `ids` (either way; none goes back
 * to waiting). Returns how many changed: one already of that status, deleted, or of
 * another project or workspace is left alone. Every row has consent (a database check),
 * so an approved one may be published (slice 7).
 */
export async function setTestimonialStatus(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  ids: readonly string[],
  status: Exclude<TestimonialStatus, "pending">,
): Promise<{ changed: number; jobIds: string[] }> {
  if (ids.length === 0) return { changed: 0, jobIds: [] };
  return db.transaction(async (tx) => {
    const rows = await tx
      .update(testimonial)
      .set({ status })
      .where(
        and(
          eq(testimonial.workspaceId, workspaceId),
          eq(testimonial.projectId, projectId),
          inArray(testimonial.id, [...ids]),
          ne(testimonial.status, status),
        ),
      )
      .returning({ id: testimonial.id });
    if (rows.length === 0) return { changed: 0, jobIds: [] };
    const jobIds = await queueProjectWalls(tx, key, workspaceId, projectId);
    return { changed: rows.length, jobIds };
  });
}

/**
 * Deletes the project's testimonials among `ids`, whatever their status; their places
 * under the plan's cap are free again. Those with a photo get one files.delete job in the
 * same transaction, so the files go once the rows have; approved ones, a rebuild of the
 * project's walls. The job ids are returned, for the queue.
 */
export async function deleteTestimonials(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  ids: readonly string[],
): Promise<{ deleted: number; jobIds: string[] }> {
  if (ids.length === 0) return { deleted: 0, jobIds: [] };
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({
        id: testimonial.id,
        avatarType: testimonial.avatarType,
        status: testimonial.status,
      })
      .from(testimonial)
      .where(
        and(
          eq(testimonial.workspaceId, workspaceId),
          eq(testimonial.projectId, projectId),
          inArray(testimonial.id, [...ids]),
        ),
      )
      .for("update");
    if (rows.length === 0) return { deleted: 0, jobIds: [] };
    const avatars = rows
      .filter((r) => r.avatarType !== null)
      .map((r) => ({ projectId, testimonialId: r.id }));
    const job =
      avatars.length > 0
        ? await insertOutbox(workspaceId, tx, key, "files.delete", { avatars })
        : null;
    await tx.delete(testimonial).where(
      and(
        eq(testimonial.workspaceId, workspaceId),
        inArray(
          testimonial.id,
          rows.map((r) => r.id),
        ),
      ),
    );
    const jobIds = job ? [job.id] : [];
    if (rows.some((r) => r.status === "approved")) {
      jobIds.push(...(await queueProjectWalls(tx, key, workspaceId, projectId)));
    }
    return { deleted: rows.length, jobIds };
  });
}

/**
 * Replaces one testimonial's tags (an empty list removes them). `saved` false when it is not
 * the project's, or is gone. An approved one's walls are rebuilt (a wall may choose by tag).
 */
export async function setTestimonialTags(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  id: string,
  tags: readonly string[],
): Promise<{ saved: boolean; jobIds: string[] }> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .update(testimonial)
      .set({ tags: [...tags] })
      .where(
        and(
          eq(testimonial.workspaceId, workspaceId),
          eq(testimonial.projectId, projectId),
          eq(testimonial.id, id),
        ),
      )
      .returning({ status: testimonial.status });
    const [row] = rows;
    if (!row) return { saved: false, jobIds: [] };
    const jobIds =
      row.status === "approved" ? await queueProjectWalls(tx, key, workspaceId, projectId) : [];
    return { saved: true, jobIds };
  });
}

/**
 * Adds one tag to the project's testimonials among `ids`, in one statement: one that has
 * it already is left as it is, and one with TAGS_MAX tags is skipped. `found` is how many
 * of `ids` are the project's; `full`, how many were skipped for having TAGS_MAX. When an
 * approved one took it, the project's walls are rebuilt.
 */
export async function addTestimonialTag(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  ids: readonly string[],
  tag: string,
): Promise<{ tagged: number; full: number; found: number; jobIds: string[] }> {
  if (ids.length === 0) return { tagged: 0, full: 0, found: 0, jobIds: [] };
  const chosen = and(
    eq(testimonial.workspaceId, workspaceId),
    eq(testimonial.projectId, projectId),
    inArray(testimonial.id, [...ids]),
  );
  const lacking = not(arrayContains(testimonial.tags, [tag]));
  return db.transaction(async (tx) => {
    const tagged = await tx
      .update(testimonial)
      .set({ tags: sql`array_append(${testimonial.tags}, ${tag}::text)` })
      .where(and(chosen, lacking, sql`cardinality(${testimonial.tags}) < ${TAGS_MAX}`))
      .returning({ status: testimonial.status });
    const [after] = await tx
      .select({ found: count(), full: sql<number>`(count(*) filter (where ${lacking}))::int` })
      .from(testimonial)
      .where(chosen);
    const jobIds = tagged.some((r) => r.status === "approved")
      ? await queueProjectWalls(tx, key, workspaceId, projectId)
      : [];
    return { tagged: tagged.length, full: after?.full ?? 0, found: after?.found ?? 0, jobIds };
  });
}

/**
 * How many of `ids` are the project's testimonials, and how many of those are approved (a
 * tag change on those can change a wall): the MCP tag tool's preview (Phase 8b slice 5).
 */
export async function chosenTestimonials(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  ids: readonly string[],
): Promise<{ found: number; approved: number }> {
  if (ids.length === 0) return { found: 0, approved: 0 };
  const [row] = await db
    .select({
      found: count(),
      approved: sql<number>`(count(*) filter (where ${testimonial.status} = 'approved'))::int`,
    })
    .from(testimonial)
    .where(
      and(
        eq(testimonial.workspaceId, workspaceId),
        eq(testimonial.projectId, projectId),
        inArray(testimonial.id, [...ids]),
      ),
    );
  return { found: row?.found ?? 0, approved: row?.approved ?? 0 };
}

/**
 * Takes one tag off the project's testimonials among `ids` that have it (Phase 8b slice 5,
 * the MCP `tag_testimonials` tool). If an approved one lost it, the project's walls are
 * rebuilt, since walls choose testimonials by tag.
 */
export async function removeTestimonialTag(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  ids: readonly string[],
  tag: string,
): Promise<{ untagged: number; jobIds: string[] }> {
  if (ids.length === 0) return { untagged: 0, jobIds: [] };
  return db.transaction(async (tx) => {
    const untagged = await tx
      .update(testimonial)
      .set({ tags: sql`array_remove(${testimonial.tags}, ${tag}::text)` })
      .where(
        and(
          eq(testimonial.workspaceId, workspaceId),
          eq(testimonial.projectId, projectId),
          inArray(testimonial.id, [...ids]),
          arrayContains(testimonial.tags, [tag]),
        ),
      )
      .returning({ status: testimonial.status });
    const jobIds = untagged.some((r) => r.status === "approved")
      ? await queueProjectWalls(tx, key, workspaceId, projectId)
      : [];
    return { untagged: untagged.length, jobIds };
  });
}
