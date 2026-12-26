import { can, isLocked } from "@papertwig/core";
import { PLANS } from "@papertwig/core/plans";
import type { Purchase } from "@papertwig/core/purchase";
import {
  type Avatar,
  LISTED_TESTIMONIALS,
  TESTIMONIAL_STATUSES,
  type TestimonialSource,
  type TestimonialStatus,
  type TestimonialWithVideo,
} from "@papertwig/core/testimonial";
import { LISTED_TAGS, type TestimonialFilters } from "@papertwig/core/testimonial-organise";
import type { PostGone, SocialPlatform } from "@papertwig/core/testimonial-post";
import { type Video, videoOf } from "@papertwig/core/testimonial-video";
import {
  and,
  arrayContains,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNotNull,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { likePattern } from "./like.ts";
import { type Db, insertOutbox, type Tx } from "./outbox.ts";
import { olderProjects } from "./project-order.ts";
import { isProjectGone, testimonialsUsed } from "./public-testimonial.ts";
import { project } from "./schema/project.ts";
import { testimonial } from "./schema/testimonial.ts";
import type { WorkspaceId } from "./tenant.ts";
import { workspacePlan } from "./workspace.ts";

// Tenant repository for Dandelion Testimonials (Phase 8 slices 1 to 4): what the dashboard
// does (approving, rejecting, deleting and tagging are in testimonial-decide.ts). Every
// function takes the workspace id first; a project or testimonial of another
// workspace reads as not found. Visitors' testimonials go through public-testimonial.ts.

export type OwnerTestimonial = {
  id: string;
  /** null for a social post (slice 6), which has no rating. */
  rating: number | null;
  text: string;
  authorName: string;
  authorRole: string | null;
  /** A social post's (slice 6): its platform, link, date and optional handle. */
  post: {
    platform: SocialPlatform;
    url: string;
    postedOn: string;
    handle: string | null;
    /** Read from the platform, not typed by the owner, and checked daily. */
    verified: boolean;
    /** Verified, but no longer there as it was, so on no wall. */
    gone: PostGone | null;
  } | null;
  /** Slice 8: the YouTube or Loom video, if one was given. */
  video: Video | null;
  /**
   * The email they proved is theirs, and what the payment provider said of it (Phase 10); null
   * without one. `purchase` is null until the provider was asked.
   */
  buyer: { email: string; purchase: Purchase | null } | null;
  hasAvatar: boolean;
  status: TestimonialStatus;
  source: TestimonialSource;
  tags: string[];
  createdAt: Date;
};

export type TestimonialOverview = {
  /** The collection form takes testimonials. */
  open: boolean;
  /** Every status together, whatever the filters; not the hidden ones. */
  total: number;
  /** Kept hidden past the plan's testimonials (Phase 9 slice 5), in this project. */
  hidden: number;
  /** How many of each status match the filters. */
  counts: Record<TestimonialStatus, number>;
  /** The page shown, from 1: the last one when the address asks for more. */
  page: number;
  /** One page of the tab shown that matches the filters, newest first. */
  testimonials: OwnerTestimonial[];
  /** The project's LISTED_TAGS most used tags, by name. */
  tags: string[];
};

/**
 * The project's collection switch, how many testimonials it has of each status, and the
 * newest of one status (the approval queue's tab), newest first; null: no project. The
 * filters (slice 4): `q` matches the words, name or role; `rating` is that many stars and
 * up; `tag` is one of its tags; `page` is of `size` each. The counts follow the filters;
 * `total` and `hidden` do not. Posts that are gone (`postGone`) come first, so the owner
 * finds the ones that came off the walls; among the rejected they stay in their place.
 */
export async function testimonialOverview(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  filters: TestimonialFilters = { show: "pending", q: "" },
  size = LISTED_TESTIMONIALS,
): Promise<TestimonialOverview | null> {
  const [found] = await db
    .select({ open: project.testimonialsOpen })
    .from(project)
    .where(and(eq(project.workspaceId, workspaceId), eq(project.id, projectId)));
  if (!found) return null;
  const where = and(eq(testimonial.workspaceId, workspaceId), eq(testimonial.projectId, projectId));
  const match = matching(filters) ?? sql`true`;
  const byStatus = await db
    .select({
      status: testimonial.status,
      all: count(),
      n: sql<number>`(count(*) filter (where ${match}))::int`,
    })
    .from(testimonial)
    .where(where)
    .groupBy(testimonial.status);
  const counts = Object.fromEntries(TESTIMONIAL_STATUSES.map((s) => [s, 0])) as Record<
    TestimonialStatus,
    number
  >;
  let total = 0;
  let hidden = 0;
  for (const r of byStatus) {
    if (r.status === "over_quota") {
      hidden = r.all;
      continue;
    }
    counts[r.status] = r.n;
    total += r.all;
  }
  const page = Math.min(filters.page ?? 1, Math.max(1, Math.ceil(counts[filters.show] / size)));
  const rows = await db
    .select({
      id: testimonial.id,
      rating: testimonial.rating,
      text: testimonial.text,
      authorName: testimonial.authorName,
      authorRole: testimonial.authorRole,
      authorHandle: testimonial.authorHandle,
      platform: testimonial.platform,
      postUrl: testimonial.postUrl,
      postedOn: testimonial.postedOn,
      postVersion: testimonial.postVersion,
      postGone: testimonial.postGone,
      authorEmail: testimonial.authorEmail,
      purchase: testimonial.purchase,
      videoProvider: testimonial.videoProvider,
      videoId: testimonial.videoId,
      avatarType: testimonial.avatarType,
      source: testimonial.source,
      tags: testimonial.tags,
      createdAt: testimonial.createdAt,
    })
    .from(testimonial)
    .where(and(where, eq(testimonial.status, filters.show), match))
    .orderBy(
      ...(filters.show === "rejected" ? [] : [desc(isNotNull(testimonial.postGone))]),
      desc(testimonial.createdAt),
      desc(testimonial.id),
    )
    .limit(size)
    .offset((page - 1) * size);
  const each = db
    .select({ tag: sql<string>`unnest(${testimonial.tags})`.as("tag") })
    .from(testimonial)
    .where(where)
    .as("each");
  const tags = await db
    .select({ tag: each.tag })
    .from(each)
    .groupBy(each.tag)
    .orderBy(desc(count()), asc(each.tag))
    .limit(LISTED_TAGS);
  return {
    open: found.open,
    total,
    hidden,
    counts,
    page,
    testimonials: rows.map(
      ({
        avatarType,
        authorHandle,
        platform,
        postUrl,
        postedOn,
        postVersion,
        postGone,
        authorEmail,
        purchase,
        videoProvider,
        videoId,
        ...r
      }) => ({
        ...r,
        buyer: authorEmail ? { email: authorEmail, purchase } : null,
        status: filters.show,
        hasAvatar: avatarType !== null,
        video: videoOf(videoProvider, videoId),
        post:
          platform && postUrl && postedOn
            ? {
                platform,
                url: postUrl,
                postedOn,
                handle: authorHandle,
                verified: postVersion !== null,
                gone: postGone,
              }
            : null,
      }),
    ),
    tags: tags.map((t) => t.tag).sort(),
  };
}

/** The filters' condition, or undefined when none is set. */
function matching(f: TestimonialFilters): SQL | undefined {
  const pattern = likePattern(f.q);
  return and(
    f.q === ""
      ? undefined
      : or(
          ilike(testimonial.text, pattern),
          ilike(testimonial.authorName, pattern),
          ilike(testimonial.authorRole, pattern),
        ),
    f.rating === undefined ? undefined : gte(testimonial.rating, f.rating),
    f.tag === undefined ? undefined : arrayContains(testimonial.tags, [f.tag]),
  );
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
export type NewTestimonial = TestimonialWithVideo & {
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
            videoProvider: r.video?.provider ?? null,
            videoId: r.video?.id ?? null,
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

/**
 * For a short-lived link: the testimonial with an avatar and its project's pages host; not
 * one hidden past the plan's.
 */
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
        ne(testimonial.status, "over_quota"),
        isNotNull(testimonial.avatarType),
      ),
    );
  return row ?? null;
}

/**
 * Before projects are deleted (their testimonials cascade): adds a files.delete job for
 * those with avatars or a logo on their collection page (the same prefix), and returns its
 * id, or null when none have any. Locks the projects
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
    .select({ id: project.id, logo: project.collectLogo })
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
  const withFiles = new Set(rows.map((r) => r.projectId));
  for (const p of locked) if (p.logo) withFiles.add(p.id);
  if (withFiles.size === 0) return null;
  const { id } = await insertOutbox(workspaceId, tx, key, "files.delete", {
    projectIds: [...withFiles],
  });
  return id;
}
