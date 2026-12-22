import { can, isLocked } from "@papertwig/core";
import { PLANS } from "@papertwig/core/plans";
import {
  type Avatar,
  LISTED_TESTIMONIALS,
  TESTIMONIAL_STATUSES,
  type TestimonialContent,
  type TestimonialSource,
  type TestimonialStatus,
} from "@papertwig/core/testimonial";
import { and, count, desc, eq, inArray, isNotNull, type SQL, sql } from "drizzle-orm";
import { type Db, insertOutbox, type Tx } from "./outbox.ts";
import { olderProjects } from "./project-order.ts";
import { isProjectGone, testimonialsUsed } from "./public-testimonial.ts";
import { project } from "./schema/project.ts";
import { testimonial } from "./schema/testimonial.ts";
import type { WorkspaceId } from "./tenant.ts";
import { workspacePlan } from "./workspace.ts";

// Tenant repository for Dandelion Testimonials (Phase 8 slices 1 to 3): what the dashboard
// does (approving, rejecting and deleting are in testimonial-decide.ts). Every function takes the workspace id first; a project or testimonial of another
// workspace reads as not found. Visitors' testimonials go through public-testimonial.ts.

export type OwnerTestimonial = {
  id: string;
  rating: number;
  text: string;
  authorName: string;
  authorRole: string | null;
  hasAvatar: boolean;
  status: TestimonialStatus;
  source: TestimonialSource;
  createdAt: Date;
};

export type TestimonialOverview = {
  /** The collection form takes testimonials. */
  open: boolean;
  /** Every status together. */
  total: number;
  counts: Record<TestimonialStatus, number>;
  /** The newest LISTED_TESTIMONIALS of the status shown. */
  testimonials: OwnerTestimonial[];
};

/**
 * The project's collection switch, how many testimonials it has of each status, and the
 * newest of one status (the approval queue's tab), newest first; null: no project.
 */
export async function testimonialOverview(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  show: TestimonialStatus = "pending",
): Promise<TestimonialOverview | null> {
  const [found] = await db
    .select({ open: project.testimonialsOpen })
    .from(project)
    .where(and(eq(project.workspaceId, workspaceId), eq(project.id, projectId)));
  if (!found) return null;
  const where = and(eq(testimonial.workspaceId, workspaceId), eq(testimonial.projectId, projectId));
  const byStatus = await db
    .select({ status: testimonial.status, n: count() })
    .from(testimonial)
    .where(where)
    .groupBy(testimonial.status);
  const counts = Object.fromEntries(TESTIMONIAL_STATUSES.map((s) => [s, 0])) as Record<
    TestimonialStatus,
    number
  >;
  for (const r of byStatus) counts[r.status] = r.n;
  const rows = await db
    .select({
      id: testimonial.id,
      rating: testimonial.rating,
      text: testimonial.text,
      authorName: testimonial.authorName,
      authorRole: testimonial.authorRole,
      avatarType: testimonial.avatarType,
      status: testimonial.status,
      source: testimonial.source,
      createdAt: testimonial.createdAt,
    })
    .from(testimonial)
    .where(and(where, eq(testimonial.status, show)))
    .orderBy(desc(testimonial.createdAt), desc(testimonial.id))
    .limit(LISTED_TESTIMONIALS);
  return {
    open: found.open,
    total: byStatus.reduce((sum, r) => sum + r.n, 0),
    counts,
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

/** A testimonial the owner adds: its id is made first, so its photo can go to R2 under it. */
export type NewTestimonial = TestimonialContent & {
  id: string;
  avatar: (Pick<Avatar, "contentType"> & { size: number }) | null;
};

export type AddTestimonialsResult =
  /** `stored` 0: this key was used already, so they were stored before. */
  | { ok: true; stored: number }
  | { ok: false; error: "not_found" | "locked" }
  /** `room`: how many still fit, for the owner to import fewer. */
  | { ok: false; error: "full"; limit: number; room: number };

/**
 * Testimonials the owner adds by hand (one) or by CSV import (many), all or none, as
 * `pending` for the approval queue (slice 3). Each records that `userId` ticked that they
 * have the person's permission to publish, and when. Not into a locked project (as the
 * collection form), and only within the plan's testimonials: the whole set must fit. Row
 * `i` gets the key md5(key:i), unique per project, so the same add or import sent twice is
 * stored once. A project deleted meanwhile fails its foreign key: "not_found".
 */
export async function addTestimonials(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  rows: readonly NewTestimonial[],
  by: { source: "manual" | "import"; key: string; userId: string },
): Promise<AddTestimonialsResult> {
  if (rows.length === 0) return { ok: true, stored: 0 };
  const rowKey = (i: number) => sql`md5(${`${by.key}:${i}`}::text)::uuid`;
  try {
    return await db.transaction(async (tx): Promise<AddTestimonialsResult> => {
      const [found] = await tx
        .select({ id: project.id, older: olderProjects })
        .from(project)
        .where(and(eq(project.workspaceId, workspaceId), eq(project.id, projectId)));
      if (!found) return { ok: false, error: "not_found" };
      const plan = await workspacePlan(tx, workspaceId);
      if (isLocked(found.older, PLANS[plan].limits.projects)) return { ok: false, error: "locked" };
      const used = await testimonialsUsed(tx, workspaceId);
      // Under the lock, so a repeat sent at once waits for the first and finds its rows.
      const [repeat] = await tx
        .select({ id: testimonial.id })
        .from(testimonial)
        .where(and(eq(testimonial.projectId, projectId), eq(testimonial.submitKey, rowKey(0))));
      if (repeat) return { ok: true, stored: 0 };
      const decision = can(plan, "testimonial.create", used + rows.length - 1);
      if (!decision.ok) {
        const room = Math.max(0, decision.limit - used);
        return { ok: false, error: "full", limit: decision.limit, room };
      }
      const consentAt = new Date();
      const stored = await tx
        .insert(testimonial)
        .values(
          rows.map((r, i) => ({
            id: r.id,
            workspaceId,
            projectId,
            rating: r.rating,
            text: r.text,
            authorName: r.name,
            authorRole: r.role === "" ? null : r.role,
            avatarType: r.avatar?.contentType ?? null,
            avatarSize: r.avatar?.size ?? null,
            source: by.source,
            consentAt,
            consentBy: by.userId,
            submitKey: rowKey(i),
          })),
        )
        .onConflictDoNothing({ target: [testimonial.projectId, testimonial.submitKey] })
        .returning({ id: testimonial.id });
      return { ok: true, stored: stored.length };
    });
  } catch (err) {
    if (isProjectGone(err)) return { ok: false, error: "not_found" };
    throw err;
  }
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
