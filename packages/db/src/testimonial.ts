import type { TestimonialStatus } from "@papertwig/core/testimonial";
import { and, count, desc, eq, inArray, isNotNull, type SQL } from "drizzle-orm";
import { type Db, insertOutbox, type Tx } from "./outbox.ts";
import { project } from "./schema/project.ts";
import { testimonial } from "./schema/testimonial.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for Dandelion Testimonials (Phase 8 slice 1): what the dashboard does.
// Every function takes the workspace id first; a project or testimonial of another
// workspace reads as not found. Visitors' testimonials go through public-testimonial.ts.

/** The dashboard lists the newest this many (slice 4 adds search and filters). */
export const LISTED_TESTIMONIALS = 100;

export type OwnerTestimonial = {
  id: string;
  rating: number;
  text: string;
  authorName: string;
  authorRole: string | null;
  hasAvatar: boolean;
  status: TestimonialStatus;
  createdAt: Date;
};

export type TestimonialOverview = {
  /** The collection form takes testimonials. */
  open: boolean;
  total: number;
  /** The newest LISTED_TESTIMONIALS. */
  testimonials: OwnerTestimonial[];
};

/** The project's collection switch and its testimonials, newest first; null: no project. */
export async function testimonialOverview(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
): Promise<TestimonialOverview | null> {
  const [found] = await db
    .select({ open: project.testimonialsOpen })
    .from(project)
    .where(and(eq(project.workspaceId, workspaceId), eq(project.id, projectId)));
  if (!found) return null;
  const where = and(eq(testimonial.workspaceId, workspaceId), eq(testimonial.projectId, projectId));
  const [total] = await db.select({ n: count() }).from(testimonial).where(where);
  const rows = await db
    .select({
      id: testimonial.id,
      rating: testimonial.rating,
      text: testimonial.text,
      authorName: testimonial.authorName,
      authorRole: testimonial.authorRole,
      avatarType: testimonial.avatarType,
      status: testimonial.status,
      createdAt: testimonial.createdAt,
    })
    .from(testimonial)
    .where(where)
    .orderBy(desc(testimonial.createdAt), desc(testimonial.id))
    .limit(LISTED_TESTIMONIALS);
  return {
    open: found.open,
    total: total?.n ?? 0,
    testimonials: rows.map(({ avatarType, ...r }) => ({ ...r, hasAvatar: avatarType !== null })),
  };
}

/** Switches the project's collection form on or off. */
export async function setTestimonialsOpen(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  open: boolean,
): Promise<{ ok: true } | { ok: false; error: "not_found" }> {
  const rows = await db
    .update(project)
    .set({ testimonialsOpen: open })
    .where(and(eq(project.workspaceId, workspaceId), eq(project.id, projectId)))
    .returning({ id: project.id });
  return rows.length > 0 ? { ok: true } : { ok: false, error: "not_found" };
}

/** For a short-lived link: the testimonial with an avatar and its project's pages host. */
export async function findAvatarForLink(
  workspaceId: WorkspaceId,
  db: Db,
  testimonialId: string,
): Promise<{ id: string; projectSlug: string } | null> {
  const [row] = await db
    .select({ id: testimonial.id, projectSlug: project.slug })
    .from(testimonial)
    .innerJoin(
      project,
      and(eq(project.workspaceId, testimonial.workspaceId), eq(project.id, testimonial.projectId)),
    )
    .where(
      and(
        eq(testimonial.workspaceId, workspaceId),
        eq(testimonial.id, testimonialId),
        isNotNull(testimonial.avatarType),
      ),
    );
  return row ?? null;
}

/**
 * Before projects are deleted (their testimonials cascade): adds a files.delete job for
 * those with avatars, and returns its id, or null when none have any. Locks the projects
 * first, so a visitor's testimonial cannot be stored for them meanwhile: its foreign key
 * check waits for the delete, then fails, and the visitor's request removes its avatar.
 */
export async function queueAvatarsDelete(
  workspaceId: WorkspaceId,
  tx: Tx,
  key: CryptoKey,
  projects: SQL,
): Promise<string | null> {
  const locked = await tx
    .select({ id: project.id })
    .from(project)
    .where(and(eq(project.workspaceId, workspaceId), projects))
    .for("update");
  if (locked.length === 0) return null;
  const rows = await tx
    .selectDistinct({ projectId: testimonial.projectId })
    .from(testimonial)
    .where(
      and(
        eq(testimonial.workspaceId, workspaceId),
        inArray(
          testimonial.projectId,
          locked.map((p) => p.id),
        ),
        isNotNull(testimonial.avatarType),
      ),
    );
  if (rows.length === 0) return null;
  const { id } = await insertOutbox(workspaceId, tx, key, "files.delete", {
    projectIds: rows.map((r) => r.projectId),
  });
  return id;
}
