import type { TestimonialStatus } from "@papertwig/core/testimonial";
import { TAGS_MAX } from "@papertwig/core/testimonial-organise";
import { and, arrayContains, count, eq, inArray, ne, not, sql } from "drizzle-orm";
import { type Db, insertOutbox } from "./outbox.ts";
import { testimonial } from "./schema/testimonial.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for Dandelion Testimonials' approval queue (Phase 8 slice 3) and tags
// (slice 4). Every function takes the workspace id first; testimonials of another project
// or workspace are left alone. Approve, reject and tag are open to members; delete is the
// owner's (the action checks canManageWorkspace). Tags come cleaned and checked (core
// testimonial-organise.ts).

/**
 * Approves or rejects the project's testimonials among `ids` (either way; none goes back
 * to waiting). Returns how many changed: one already of that status, deleted, or of
 * another project or workspace is left alone. Every row has consent (a database check),
 * so an approved one may be published (slice 7).
 */
export async function setTestimonialStatus(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  ids: readonly string[],
  status: Exclude<TestimonialStatus, "pending">,
): Promise<number> {
  if (ids.length === 0) return 0;
  const rows = await db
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
  return rows.length;
}

/**
 * Deletes the project's testimonials among `ids`, whatever their status; their places
 * under the plan's cap are free again. Those with a photo get one files.delete job in the
 * same transaction (its id returned, for the queue), so the files go once the rows have.
 */
export async function deleteTestimonials(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  ids: readonly string[],
): Promise<{ deleted: number; jobId: string | null }> {
  if (ids.length === 0) return { deleted: 0, jobId: null };
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: testimonial.id, avatarType: testimonial.avatarType })
      .from(testimonial)
      .where(
        and(
          eq(testimonial.workspaceId, workspaceId),
          eq(testimonial.projectId, projectId),
          inArray(testimonial.id, [...ids]),
        ),
      )
      .for("update");
    if (rows.length === 0) return { deleted: 0, jobId: null };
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
    return { deleted: rows.length, jobId: job?.id ?? null };
  });
}

/**
 * Replaces one testimonial's tags (an empty list removes them). False when it is not the
 * project's, or is gone.
 */
export async function setTestimonialTags(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  id: string,
  tags: readonly string[],
): Promise<boolean> {
  const rows = await db
    .update(testimonial)
    .set({ tags: [...tags] })
    .where(
      and(
        eq(testimonial.workspaceId, workspaceId),
        eq(testimonial.projectId, projectId),
        eq(testimonial.id, id),
      ),
    )
    .returning({ id: testimonial.id });
  return rows.length > 0;
}

/**
 * Adds one tag to the project's testimonials among `ids`, in one statement: one that has
 * it already is left as it is, and one with TAGS_MAX tags is skipped. `found` is how many
 * of `ids` are the project's; `full`, how many were skipped for having TAGS_MAX.
 */
export async function addTestimonialTag(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  ids: readonly string[],
  tag: string,
): Promise<{ tagged: number; full: number; found: number }> {
  if (ids.length === 0) return { tagged: 0, full: 0, found: 0 };
  const chosen = and(
    eq(testimonial.workspaceId, workspaceId),
    eq(testimonial.projectId, projectId),
    inArray(testimonial.id, [...ids]),
  );
  const lacking = not(arrayContains(testimonial.tags, [tag]));
  const tagged = await db
    .update(testimonial)
    .set({ tags: sql`array_append(${testimonial.tags}, ${tag}::text)` })
    .where(and(chosen, lacking, sql`cardinality(${testimonial.tags}) < ${TAGS_MAX}`))
    .returning({ id: testimonial.id });
  const [after] = await db
    .select({ found: count(), full: sql<number>`(count(*) filter (where ${lacking}))::int` })
    .from(testimonial)
    .where(chosen);
  return { tagged: tagged.length, full: after?.full ?? 0, found: after?.found ?? 0 };
}
