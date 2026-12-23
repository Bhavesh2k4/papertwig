import { can, isLocked } from "@papertwig/core";
import { PLANS, type PlanKey } from "@papertwig/core/plans";
import type { Avatar, SubmitTestimonialFields } from "@papertwig/core/testimonial";
import type { Video } from "@papertwig/core/testimonial-video";
import { and, count, eq, isNotNull } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { inAccountOf, lockAccount } from "./account.ts";
import type { Db, Tx } from "./outbox.ts";
import { olderProjects } from "./project-order.ts";
import { project } from "./schema/project.ts";
import { testimonial } from "./schema/testimonial.ts";
import { workspacePlan } from "./workspace.ts";

// Testimonials seen from outside a signed-in workspace (Phase 8 slice 1; ARCHITECTURE.md,
// Testimonials): the collection form on the pages Worker, and the avatar file it serves.
// Not a tenant repository: the workspace comes from the host's project (its globally unique
// slug), never from request input (AGENTS.md); every later read is scoped by it. Slice 7:
// an approved testimonial's photo, public on its walls. Also the
// cap's count and the deleted-project check, shared with the dashboard's add (testimonial.ts).

/** A new testimonial's id, made before its avatar is stored under it. */
export function newTestimonialId(): string {
  return uuidv7();
}

export type Collection = {
  workspaceId: string;
  projectId: string;
  projectName: string;
  plan: PlanKey;
  /** "locked": past the plan's projects after a downgrade; it shows but takes nothing. */
  state: "open" | "locked";
  /** The "Made with papertwig" badge: on plans that cannot remove it. */
  badge: boolean;
};

/**
 * The collection form of the project at `projectSlug`, or null when there is no such
 * project or its owner has not switched it on. One query and the plan: on every view.
 */
export async function collectionOfSlug(
  db: Db | Tx,
  projectSlug: string,
): Promise<Collection | null> {
  const [row] = await db
    .select({
      workspaceId: project.workspaceId,
      projectId: project.id,
      projectName: project.name,
      open: project.testimonialsOpen,
      olderProjects,
    })
    .from(project)
    .where(eq(project.slug, projectSlug));
  if (!row?.open) return null;
  const key = await workspacePlan(db, row.workspaceId);
  const plan = PLANS[key];
  return {
    workspaceId: row.workspaceId,
    projectId: row.projectId,
    projectName: row.projectName,
    plan: key,
    state: isLocked(row.olderProjects, plan.limits.projects) ? "locked" : "open",
    badge: !plan.badgeRemovable,
  };
}

export type SaveTestimonialResult =
  /** `stored` false: this page's key was used already, so it was stored before. */
  { ok: true; stored: boolean } | { ok: false; error: "closed" | "full" };

/**
 * Stores a visitor's testimonial as `pending`, for the approval queue (slice 3), once the
 * avatar (if any) is in R2 under `id`. Checked again inside the transaction: the project
 * still takes them (on and not locked) and the owner's account is under the plan's
 * testimonials (core can; every row counts, waiting or not, across the account's
 * workspaces), under the account's lock so two at once cannot both take the last place.
 * A project deleted meanwhile fails its foreign key: "closed". On anything but a new row
 * the caller removes the avatar it stored.
 */
export async function saveTestimonial(
  db: Db,
  projectSlug: string,
  id: string,
  input: Omit<SubmitTestimonialFields, "turnstileToken" | "website" | "consent" | "video"> & {
    video?: Video | null;
  },
  avatar: (Pick<Avatar, "contentType"> & { size: number }) | null,
): Promise<SaveTestimonialResult> {
  try {
    return await db.transaction(async (tx): Promise<SaveTestimonialResult> => {
      const found = await collectionOfSlug(tx, projectSlug);
      if (found?.state !== "open") return { ok: false, error: "closed" };
      const ws = found.workspaceId;
      if (!can(found.plan, "testimonial.create", await testimonialsUsed(tx, ws)).ok) {
        return { ok: false, error: "full" };
      }
      const rows = await tx
        .insert(testimonial)
        .values({
          id,
          workspaceId: ws,
          projectId: found.projectId,
          rating: input.rating,
          text: input.text,
          authorName: input.name,
          authorRole: input.role === "" ? null : input.role,
          videoProvider: input.video?.provider ?? null,
          videoId: input.video?.id ?? null,
          avatarType: avatar?.contentType ?? null,
          avatarSize: avatar?.size ?? null,
          consentAt: new Date(),
          submitKey: input.submitKey,
        })
        .onConflictDoNothing({ target: [testimonial.projectId, testimonial.submitKey] })
        .returning({ id: testimonial.id });
      return { ok: true, stored: rows.length > 0 };
    });
  } catch (err) {
    if (isProjectGone(err)) return { ok: false, error: "closed" };
    throw err;
  }
}

export type ServedAvatar = {
  id: string;
  workspaceId: string;
  projectId: string;
  contentType: string;
  size: number;
};

/** The avatar of testimonial `id`, if it has one and belongs to the host's project. */
export async function findServedAvatar(
  db: Db,
  projectSlug: string,
  id: string,
): Promise<ServedAvatar | null> {
  const [row] = await db
    .select({
      id: testimonial.id,
      workspaceId: testimonial.workspaceId,
      projectId: testimonial.projectId,
      contentType: testimonial.avatarType,
      size: testimonial.avatarSize,
    })
    .from(testimonial)
    .innerJoin(
      project,
      and(eq(project.workspaceId, testimonial.workspaceId), eq(project.id, testimonial.projectId)),
    )
    .where(
      and(eq(testimonial.id, id), eq(project.slug, projectSlug), isNotNull(testimonial.avatarType)),
    );
  if (!row?.contentType || row.size === null) return null;
  return { ...row, contentType: row.contentType, size: row.size };
}

/**
 * The photo of testimonial `id` for a wall (slice 7): only when it is approved, belongs to
 * the host's project and has one. Rejecting or deleting it stops new loads.
 */
export async function findPublicAvatar(
  db: Db,
  projectSlug: string,
  id: string,
): Promise<ServedAvatar | null> {
  const [row] = await db
    .select({
      id: testimonial.id,
      workspaceId: testimonial.workspaceId,
      projectId: testimonial.projectId,
      contentType: testimonial.avatarType,
      size: testimonial.avatarSize,
    })
    .from(testimonial)
    .innerJoin(
      project,
      and(eq(project.workspaceId, testimonial.workspaceId), eq(project.id, testimonial.projectId)),
    )
    .where(
      and(
        eq(testimonial.id, id),
        eq(project.slug, projectSlug),
        eq(testimonial.status, "approved"),
        isNotNull(testimonial.avatarType),
      ),
    );
  if (!row?.contentType || row.size === null) return null;
  return { ...row, contentType: row.contentType, size: row.size };
}

/**
 * Takes the account's testimonials lock until the transaction ends, then counts them: every
 * row counts, waiting, approved or rejected, across the owner's workspaces (core can). Two
 * stores at once cannot both take the last place.
 */
export async function testimonialsUsed(tx: Tx, workspaceId: string): Promise<number> {
  await lockAccount(tx, workspaceId, "testimonials");
  const [used] = await tx
    .select({ n: count() })
    .from(testimonial)
    .where(inAccountOf(testimonial.workspaceId, workspaceId));
  return used?.n ?? 0;
}

/** The project was deleted while a testimonial was being stored for it. */
export function isProjectGone(err: unknown): boolean {
  // drizzle wraps the pg error; look through `cause` for Postgres's code and constraint.
  for (let e: unknown = err; e instanceof Error; e = e.cause) {
    const pg = e as Error & { code?: unknown; constraint?: unknown };
    if (pg.code === "23503" && pg.constraint === "testimonial_project_fk") return true;
  }
  return false;
}
