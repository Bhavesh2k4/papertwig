import { can, isLocked } from "@papertwig/core";
import { hasFeature, PLANS, type PlanKey } from "@papertwig/core/plans";
import { HIDDEN_TESTIMONIALS_MAX } from "@papertwig/core/release";
import type { Avatar, SubmitTestimonialFields } from "@papertwig/core/testimonial";
import { type CollectPage, collectPageOf } from "@papertwig/core/testimonial-collect";
import type { Video } from "@papertwig/core/testimonial-video";
import { and, count, eq, isNotNull, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { inAccountOf, lockAccount } from "./account.ts";
import type { Db, Tx } from "./outbox.ts";
import { olderProjects } from "./project-order.ts";
import { inviteReplied } from "./public-invite.ts";
import { paymentConnection } from "./schema/payment.ts";
import { project } from "./schema/project.ts";
import { testimonial } from "./schema/testimonial.ts";
import { workspacePlan } from "./workspace.ts";

// Testimonials seen from outside a signed-in workspace (Phase 8 slice 1; ARCHITECTURE.md,
// Testimonials): the collection form on the pages Worker, and the avatar file it serves.
// Not a tenant repository: the workspace comes from the host's project (its globally unique
// slug), never from request input (AGENTS.md); every later read is scoped by it. (A wall's
// photos are served from the wall's KV copy, pages lib/files.ts, since the exit gate.) Also
// the cap's count and the deleted-project check, shared with the dashboard's add (testimonial.ts).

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
  /** Its words, questions and theme, and its logo while the plan has one. */
  page: CollectPage;
  logoId: string | null;
  /** Asks for the email they paid with: payments are connected, on a plan that has it. */
  asksEmail: boolean;
  /** The plan emails invites to it. */
  invites: boolean;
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
      page: project.collectPage,
      logo: project.collectLogo,
      payments: paymentConnection.id,
      olderProjects,
    })
    .from(project)
    .leftJoin(
      paymentConnection,
      and(
        eq(paymentConnection.workspaceId, project.workspaceId),
        eq(paymentConnection.projectId, project.id),
      ),
    )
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
    page: collectPageOf(row.page, row.projectName),
    logoId: hasFeature(key, "logo") ? (row.logo?.id ?? null) : null,
    asksEmail: row.payments !== null && hasFeature(key, "verifiedPurchase"),
    invites: hasFeature(key, "testimonialInvites"),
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
 * Past the plan's it is kept as `over_quota`, hidden until there is room
 * (testimonial-release.ts), and refused only once HIDDEN_TESTIMONIALS_MAX of them wait; the
 * visitor sees no difference. A project deleted meanwhile fails its foreign key: "closed".
 * On anything but a new row the caller removes the avatar it stored.
 */
export async function saveTestimonial(
  db: Db,
  projectSlug: string,
  id: string,
  input: Omit<
    SubmitTestimonialFields,
    | "turnstileToken"
    | "website"
    | "consent"
    | "video"
    | "email"
    | "emailId"
    | "invite"
    | "inviteToken"
  > & {
    video?: Video | null;
    /** Proved theirs by the caller (email-code.ts, or an invite's link); "" for none. */
    email?: string;
    /** The invite whose link they came by, checked by the caller. */
    inviteId?: string | undefined;
  },
  avatar: (Pick<Avatar, "contentType"> & { size: number }) | null,
): Promise<SaveTestimonialResult> {
  try {
    return await db.transaction(async (tx): Promise<SaveTestimonialResult> => {
      const found = await collectionOfSlug(tx, projectSlug);
      if (found?.state !== "open") return { ok: false, error: "closed" };
      const ws = found.workspaceId;
      const { used, hidden } = await countTestimonials(tx, ws);
      const fits = can(found.plan, "testimonial.create", used).ok;
      if (!fits && hidden >= HIDDEN_TESTIMONIALS_MAX) return { ok: false, error: "full" };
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
          status: fits ? "pending" : "over_quota",
          consentAt: new Date(),
          submitKey: input.submitKey,
          authorEmail: input.email || null,
        })
        .onConflictDoNothing({ target: [testimonial.projectId, testimonial.submitKey] })
        .returning({ id: testimonial.id });
      if (rows.length > 0)
        await inviteReplied(tx, found, { inviteId: input.inviteId, email: input.email });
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

/** The collection page's logo at the host's project, if `logoId` is the one it has now. */
export async function findCollectLogo(
  db: Db,
  projectSlug: string,
  logoId: string,
): Promise<{ workspaceId: string; projectId: string; contentType: string } | null> {
  const [row] = await db
    .select({ workspaceId: project.workspaceId, projectId: project.id, logo: project.collectLogo })
    .from(project)
    .where(eq(project.slug, projectSlug));
  if (row?.logo?.id !== logoId) return null;
  return { workspaceId: row.workspaceId, projectId: row.projectId, contentType: row.logo.type };
}

/**
 * Takes the account's testimonials lock until the transaction ends, then counts them: every
 * row counts, waiting, approved, rejected or hidden, across the owner's workspaces (core
 * can). Two stores at once cannot both take the last place. `hidden`: of `used`, those kept
 * past the plan's (`over_quota`).
 */
export async function countTestimonials(
  tx: Tx,
  workspaceId: string,
): Promise<{ used: number; hidden: number }> {
  await lockAccount(tx, workspaceId, "testimonials");
  const [row] = await tx
    .select({
      used: count(),
      hidden: sql<number>`(count(*) filter (where ${testimonial.status} = 'over_quota'))::int`,
    })
    .from(testimonial)
    .where(inAccountOf(testimonial.workspaceId, workspaceId));
  return row ?? { used: 0, hidden: 0 };
}

/** countTestimonials for the owner's own adds, which need only how many there are. */
export async function testimonialsUsed(tx: Tx, workspaceId: string): Promise<number> {
  return (await countTestimonials(tx, workspaceId)).used;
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
