import type { TestimonialStatus } from "@papertwig/core/testimonial";
import { and, eq, inArray, ne } from "drizzle-orm";
import { type Db, insertOutbox } from "./outbox.ts";
import { testimonial } from "./schema/testimonial.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for Dandelion Testimonials' approval queue (Phase 8 slice 3). Every
// function takes the workspace id first; testimonials of another project or workspace are
// left alone. Approve and reject are open to members; delete is the owner's (the action
// checks canManageWorkspace).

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
