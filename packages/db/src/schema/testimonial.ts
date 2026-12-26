import { LINKEDIN_CARD } from "@papertwig/core/post-card";
import { PURCHASE_ID_MAX, PURCHASES } from "@papertwig/core/purchase";
import {
  AVATAR_TYPES,
  STORED_TESTIMONIAL_STATUSES,
  TESTIMONIAL_SOURCES,
} from "@papertwig/core/testimonial";
import { TAGS_MAX } from "@papertwig/core/testimonial-organise";
import {
  HANDLE_MAX,
  POST_GONE,
  POST_URL_MAX,
  POST_VERSION_MAX,
  SOCIAL_PLATFORMS,
} from "@papertwig/core/testimonial-post";
import { VIDEO_ID_PATTERNS, VIDEO_PROVIDERS } from "@papertwig/core/testimonial-video";
import {
  WALL_LAYOUTS,
  WALL_PICKED_MAX,
  WALL_PICKS,
  WALL_SITES_MAX,
  WALL_SLUG_MAX,
  WALL_THEMES,
} from "@papertwig/core/testimonial-wall";
import { sql } from "drizzle-orm";
import {
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { organization } from "./auth.ts";
import { project } from "./project.ts";

// Dandelion Testimonials (Phase 8; ARCHITECTURE.md, Testimonials). Slice 1: what a visitor
// sent through the project's collection form. Every row has the person's consent to publish
// (`consent_at`, a check); only approved ones are ever public (slice 3).
//
// Slice 2: `source` says where it came from. One added by hand or imported carries the
// owner's tick that they have the person's permission: `consent_by` is the user who ticked
// it, at `consent_at` (a check: set exactly when the source is not the form). It is no
// foreign key, so the record stays when that member leaves or deletes their account. An
// import's rows get keys made from the import's key and their place, so it is stored once.
//
// The avatar, when there is one, is in R2 at `w/<workspace>/t/<project>/<id>` (platform
// avatarKey), its type found from its bytes and its metadata removed (core
// image-metadata.ts); `avatar_type` and `avatar_size` are both set or both null. Avatars do
// not count against file storage (owner, 2026-12-22): the plan's testimonial cap bounds
// them. `submit_key` is made once per page load, so a retried submit is stored once.
// Rows go with their project (cascade); the project's delete job removes the avatars.
//
// Slice 5b: `source` response, from a Pitcher Forms response whose Testimonial permission
// was ticked: `consent_at` is when it was sent, `consent_by` null (the person consented),
// `submit_key` the response's id, so one response makes one testimonial.
//
// Slice 6: `source` social, a post from X, LinkedIn, Reddit, Bluesky, Threads or Product
// Hunt added with the owner's permission tick (`consent_by`, as slice 2). It has
// `platform`, `post_url` (on that platform's own host; one per project),
// `posted_on` and an optional `author_handle`, and no `rating`: these are set exactly for
// a post (checks). A post has no rating; one made from a response may have none (Phase 10).
//
// Phase 10: a post read from its platform (Bluesky; core bluesky-post.ts) instead of typed
// has `post_version`, its fingerprint there, which makes it Verified, and
// `post_checked_at`, when it was last looked at. `post_gone` says it was deleted, changed
// or hidden since: it is then on no wall, whatever its status, until a check finds it as
// it was (testimonial-check.ts). `post_card_height` is LinkedIn's own card as the owner set
// it, for that card never says how tall it is; without it a wall shows ours (post-card.ts).
//
// Phase 10, "Verified purchase" (core purchase.ts): `author_email`, lower case, is the email the
// person paid with, kept only once a code (or their invite's link) proved it is theirs and never
// public; a form response's is its `proved_email`. A card with one says "Verified email", or
// "Verified purchase" once the payment is found. `purchase` is
// what the project's payment provider said about it, `purchase_id` the payment there, and
// `purchase_checked_at` when it was last asked: null means ask now (purchase-check.ts).
//
// Slice 8: an optional video, `video_provider` (youtube, loom) and `video_id`, both or
// neither, the id in its provider's format (checks). Only these are kept, never the link
// given: every address is built from them (core testimonial-video.ts).
//
// Slice 4: `tags`, the owner's own (never on a wall), cleaned and checked by core
// testimonial-organise.ts; at most TAGS_MAX (a check). An array, not a table: slice 7
// chooses a wall's testimonials with `tags && ...`.
//
// Phase 9 slice 5: `status` over_quota, a visitor's sent when the account's testimonials
// were full: kept, hidden from the owner and every list, and made `pending` once there is
// room (testimonial-release.ts).
export const testimonial = pgTable(
  "testimonial",
  {
    id: uuid("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    rating: smallint("rating"),
    text: text("text").notNull(),
    authorName: text("author_name").notNull(),
    authorRole: text("author_role"),
    authorHandle: text("author_handle"),
    platform: text("platform", { enum: SOCIAL_PLATFORMS }),
    postUrl: text("post_url"),
    postedOn: date("posted_on", { mode: "string" }),
    postVersion: text("post_version"),
    postCheckedAt: timestamp("post_checked_at", { withTimezone: true }),
    postGone: text("post_gone", { enum: POST_GONE }),
    postCardHeight: smallint("post_card_height"),
    authorEmail: text("author_email"),
    purchase: text("purchase", { enum: PURCHASES }),
    purchaseId: text("purchase_id"),
    purchaseCheckedAt: timestamp("purchase_checked_at", { withTimezone: true }),
    videoProvider: text("video_provider", { enum: VIDEO_PROVIDERS }),
    videoId: text("video_id"),
    avatarType: text("avatar_type", { enum: AVATAR_TYPES }),
    avatarSize: integer("avatar_size"),
    status: text("status", { enum: STORED_TESTIMONIAL_STATUSES }).notNull().default("pending"),
    source: text("source", { enum: TESTIMONIAL_SOURCES }).notNull().default("form"),
    consentAt: timestamp("consent_at", { withTimezone: true }).notNull(),
    consentBy: text("consent_by"),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    submitKey: uuid("submit_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    foreignKey({
      name: "testimonial_project_fk",
      columns: [t.workspaceId, t.projectId],
      foreignColumns: [project.workspaceId, project.id],
    }).onDelete("cascade"),
    unique("testimonial_project_submit_key_unique").on(t.projectId, t.submitKey),
    index("testimonial_workspace_project_idx").on(t.workspaceId, t.projectId, t.createdAt),
    // Hidden ones, for the release of the oldest first (testimonial-release.ts).
    index("testimonial_over_quota_idx")
      .on(t.workspaceId, t.createdAt, t.id)
      .where(sql`${t.status} = 'over_quota'`),
    check("testimonial_rating", sql`${t.rating} between 1 and 5`),
    // Slice 6: a post has no rating; everything else has one, but a response's may lack it.
    check(
      "testimonial_rating_social",
      sql`${t.source} = 'response' or (${t.rating} is null) = (${t.source} = 'social')`,
    ),
    check(
      "testimonial_post",
      sql`(${t.source} = 'social') = (${t.platform} is not null and ${t.postUrl} is not null and ${t.postedOn} is not null) and (${t.source} = 'social' or ${t.authorHandle} is null)`,
    ),
    check(
      "testimonial_platform",
      sql`${t.platform} in (${sql.raw(SOCIAL_PLATFORMS.map((s) => `'${s}'`).join(", "))})`,
    ),
    check(
      "testimonial_post_url_length",
      sql`char_length(${t.postUrl}) <= ${sql.raw(String(POST_URL_MAX))}`,
    ),
    check(
      "testimonial_author_handle_length",
      sql`char_length(${t.authorHandle}) between 1 and ${sql.raw(String(HANDLE_MAX))}`,
    ),
    uniqueIndex("testimonial_project_post_url_unique").on(t.projectId, t.postUrl),
    check(
      "testimonial_post_version",
      sql`(${t.postVersion} is null) = (${t.postCheckedAt} is null) and (${t.postVersion} is null or ${t.source} = 'social') and (${t.postGone} is null or ${t.postVersion} is not null)`,
    ),
    check(
      "testimonial_post_version_length",
      sql`char_length(${t.postVersion}) between 1 and ${sql.raw(String(POST_VERSION_MAX))}`,
    ),
    check(
      "testimonial_post_gone",
      sql`${t.postGone} in (${sql.raw(POST_GONE.map((s) => `'${s}'`).join(", "))})`,
    ),
    check(
      "testimonial_post_card_height",
      sql`${t.postCardHeight} is null or (${t.platform} is not null and ${t.platform} = 'linkedin' and ${t.postCardHeight} between ${sql.raw(String(LINKEDIN_CARD.min))} and ${sql.raw(String(LINKEDIN_CARD.max))})`,
    ),
    check(
      "testimonial_author_email",
      sql`${t.authorEmail} is null or (${t.source} in ('form', 'response') and ${t.authorEmail} = lower(${t.authorEmail}) and char_length(${t.authorEmail}) between 3 and 320)`,
    ),
    check(
      "testimonial_purchase",
      sql`${t.purchase} is null or (${t.authorEmail} is not null and ${t.purchaseCheckedAt} is not null and ${t.purchase} in (${sql.raw(PURCHASES.map((s) => `'${s}'`).join(", "))}))`,
    ),
    // Set exactly for a payment that was found, whether or not it was refunded since.
    check(
      "testimonial_purchase_id",
      sql`(${t.purchase} is not null and ${t.purchase} <> 'none') = (${t.purchaseId} is not null) and (${t.purchaseId} is null or char_length(${t.purchaseId}) between 1 and ${sql.raw(String(PURCHASE_ID_MAX))})`,
    ),
    // Emails to ask the payment provider about, the longest unasked first (purchase-check.ts).
    index("testimonial_purchase_checked_idx")
      .on(t.purchaseCheckedAt)
      .where(sql`${t.authorEmail} is not null`),
    // Posts to check again, the longest unchecked first (testimonial-check.ts).
    index("testimonial_post_checked_idx")
      .on(t.postCheckedAt)
      .where(sql`${t.postVersion} is not null`),
    check(
      "testimonial_video",
      sql`(${t.videoProvider} is null) = (${t.videoId} is null) and (${t.videoProvider} <> 'youtube' or ${t.videoId} ~ ${sql.raw(`'${VIDEO_ID_PATTERNS.youtube}'`)}) and (${t.videoProvider} <> 'loom' or ${t.videoId} ~ ${sql.raw(`'${VIDEO_ID_PATTERNS.loom}'`)})`,
    ),
    check(
      "testimonial_video_provider",
      sql`${t.videoProvider} in (${sql.raw(VIDEO_PROVIDERS.map((s) => `'${s}'`).join(", "))})`,
    ),
    check("testimonial_text_length", sql`char_length(${t.text}) between 1 and 2000`),
    check("testimonial_author_name_length", sql`char_length(${t.authorName}) between 1 and 80`),
    check("testimonial_author_role_length", sql`char_length(${t.authorRole}) <= 100`),
    check(
      "testimonial_status",
      sql`${t.status} in (${sql.raw(STORED_TESTIMONIAL_STATUSES.map((s) => `'${s}'`).join(", "))})`,
    ),
    check(
      "testimonial_avatar",
      sql`(${t.avatarType} is null) = (${t.avatarSize} is null) and (${t.avatarType} is null or ${t.avatarType} in (${sql.raw(AVATAR_TYPES.map((s) => `'${s}'`).join(", "))}))`,
    ),
    check(
      "testimonial_source",
      sql`${t.source} in (${sql.raw(TESTIMONIAL_SOURCES.map((s) => `'${s}'`).join(", "))})`,
    ),
    // The person's own consent (the form, or a response's permission) has no owner tick.
    check(
      "testimonial_consent_by",
      sql`(${t.source} in ('form', 'response')) = (${t.consentBy} is null)`,
    ),
    check("testimonial_avatar_size", sql`${t.avatarSize} between 1 and 1048576`),
    check("testimonial_tags", sql`cardinality(${t.tags}) <= ${sql.raw(String(TAGS_MAX))}`),
  ],
);

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(", "));

// Slice 7: a wall shows the project's approved testimonials in public, at
// `/testimonials/<slug>` on the project's pages host and in an embed (core
// testimonial-wall.ts). `pick` says which: all, those with any of `tags` and at least
// `min_rating` (filter), or `picked` (by hand; ids, not foreign keys: a deleted or
// rejected testimonial is simply not shown). `sites` are the embed's allowed sites as CSP
// sources, checked by core. At most WALLS_PER_PROJECT per project, counted under the
// project's row lock (db testimonial-wall.ts). `snapshot_queued_at` coalesces rebuilds, as
// the board's does. Rows go with their project (cascade); the delete job removes copies.
export const testimonialWall = pgTable(
  "testimonial_wall",
  {
    id: uuid("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    layout: text("layout", { enum: WALL_LAYOUTS }).notNull(),
    pick: text("pick", { enum: WALL_PICKS }).notNull(),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    minRating: smallint("min_rating"),
    picked: uuid("picked").array().notNull().default(sql`'{}'::uuid[]`),
    theme: text("theme").notNull().default("plain"),
    sites: text("sites").array().notNull().default(sql`'{}'::text[]`),
    snapshotQueuedAt: timestamp("snapshot_queued_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    foreignKey({
      name: "testimonial_wall_project_fk",
      columns: [t.workspaceId, t.projectId],
      foreignColumns: [project.workspaceId, project.id],
    }).onDelete("cascade"),
    unique("testimonial_wall_project_slug_unique").on(t.projectId, t.slug),
    index("testimonial_wall_workspace_project_idx").on(t.workspaceId, t.projectId),
    check("testimonial_wall_name_length", sql`char_length(${t.name}) between 1 and 60`),
    check(
      "testimonial_wall_slug",
      sql`char_length(${t.slug}) <= ${sql.raw(String(WALL_SLUG_MAX))} and ${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`,
    ),
    check("testimonial_wall_layout", sql`${t.layout} in (${inList(WALL_LAYOUTS)})`),
    check("testimonial_wall_pick", sql`${t.pick} in (${inList(WALL_PICKS)})`),
    check("testimonial_wall_theme", sql`${t.theme} in (${inList(WALL_THEMES)})`),
    check("testimonial_wall_min_rating", sql`${t.minRating} between 1 and 5`),
    check("testimonial_wall_tags", sql`cardinality(${t.tags}) <= ${sql.raw(String(TAGS_MAX))}`),
    check(
      "testimonial_wall_picked",
      sql`cardinality(${t.picked}) <= ${sql.raw(String(WALL_PICKED_MAX))}`,
    ),
    check(
      "testimonial_wall_sites",
      sql`cardinality(${t.sites}) <= ${sql.raw(String(WALL_SITES_MAX))}`,
    ),
  ],
);
