import { can, isLocked } from "@papertwig/core";
import { PLANS } from "@papertwig/core/plans";
import type { Avatar } from "@papertwig/core/testimonial";
import type { PostLink } from "@papertwig/core/testimonial-post";
import { and, eq, or, sql } from "drizzle-orm";
import type { Db } from "./outbox.ts";
import { olderProjects } from "./project-order.ts";
import { isProjectGone, testimonialsUsed } from "./public-testimonial.ts";
import { project } from "./schema/project.ts";
import { testimonial } from "./schema/testimonial.ts";
import type { WorkspaceId } from "./tenant.ts";
import { workspacePlan } from "./workspace.ts";

// Tenant repository for a social post added as a testimonial (Phase 8 slice 6). The
// workspace id comes first; a project of another workspace is not found. The link was
// checked by core postLink; a Bluesky or X post's words come from there (core read-post.ts).

export type NewPost = PostLink & {
  id: string;
  text: string;
  name: string;
  /** "" is none. */
  handle: string;
  /** YYYY-MM-DD. */
  postedOn: string;
  /** Its fingerprint on its platform when we read it there; null when the owner typed it. */
  version: string | null;
  /** LinkedIn's own card as the owner set it; null for the others, and for our card. */
  cardHeight: number | null;
  avatar: (Pick<Avatar, "contentType"> & { size: number }) | null;
};

export type AddPostResult =
  /** `stored` false: this add's key was used already, so it was stored before. */
  | { ok: true; stored: boolean }
  | { ok: false; error: "not_found" | "locked" | "duplicate" }
  | { ok: false; error: "full"; limit: number };

/**
 * Adds the post as a waiting testimonial with the owner's permission tick (`consent_by`,
 * now), no rating. Not into a locked project, not beyond the plan's testimonials, and
 * one per link in a project. The add's key is its submit_key, so a retry is stored once.
 */
export async function addSocialPost(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  post: NewPost,
  by: { key: string; userId: string },
): Promise<AddPostResult> {
  try {
    return await db.transaction(async (tx): Promise<AddPostResult> => {
      const [found] = await tx
        .select({ older: olderProjects })
        .from(project)
        .where(and(eq(project.workspaceId, workspaceId), eq(project.id, projectId)));
      if (!found) return { ok: false, error: "not_found" };
      const plan = await workspacePlan(tx, workspaceId);
      if (isLocked(found.older, PLANS[plan].limits.projects)) return { ok: false, error: "locked" };
      // Under the account's lock, so the same add or link sent at once waits for the first.
      const used = await testimonialsUsed(tx, workspaceId);
      const [before] = await tx
        .select({ repeat: sql<boolean>`${testimonial.submitKey} = ${by.key}` })
        .from(testimonial)
        .where(
          and(
            eq(testimonial.projectId, projectId),
            or(eq(testimonial.submitKey, by.key), eq(testimonial.postUrl, post.url)),
          ),
        )
        .orderBy(sql`1 desc`)
        .limit(1);
      if (before)
        return before.repeat ? { ok: true, stored: false } : { ok: false, error: "duplicate" };
      const decision = can(plan, "testimonial.create", used);
      if (!decision.ok) return { ok: false, error: "full", limit: decision.limit };
      await tx.insert(testimonial).values({
        id: post.id,
        workspaceId,
        projectId,
        rating: null,
        text: post.text,
        authorName: post.name,
        authorHandle: post.handle === "" ? null : post.handle,
        avatarType: post.avatar?.contentType ?? null,
        avatarSize: post.avatar?.size ?? null,
        source: "social",
        platform: post.platform,
        postUrl: post.url,
        postedOn: post.postedOn,
        postVersion: post.version,
        postCardHeight: post.cardHeight,
        postCheckedAt: post.version === null ? null : new Date(),
        consentAt: new Date(),
        consentBy: by.userId,
        submitKey: by.key,
      });
      return { ok: true, stored: true };
    });
  } catch (err) {
    if (isProjectGone(err)) return { ok: false, error: "not_found" };
    throw err;
  }
}
