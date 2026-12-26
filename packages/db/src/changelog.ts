import { type PostInput, type PostTag, postSlug } from "@papertwig/core/changelog";
import { NOTICE_DELAY_S } from "@papertwig/core/changelog-notice";
import type { PagesSite } from "@papertwig/core/pages-url";
import { and, asc, desc, eq, like, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { setPostIdeas, shipPostIdeas } from "./changelog-ideas.ts";
import { queue } from "./feedback.ts";
import { queueFeedbackWebhooks } from "./feedback-webhook.ts";
import type { Db, Tx } from "./outbox.ts";
import { board, changelogPost } from "./schema/feedback.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for the board's changelog (Phase 7 slice 6): the dashboard's Project ›
// Feedback › Changelog. Every statement is scoped by the workspace and the project's board.
// A draft changes nothing public; publishing, editing a published post, unpublishing or
// deleting one marks the board's changelog copy due and queues its rebuild at once
// (`jobIds`), which writes the copy (db changelog-copy.ts). Slice 7: a post links the ideas
// it shipped (db changelog-ideas.ts); publishing marks them shipped and, with `notify` (a
// paid plan; PAGES_URL for the links), queues the emails to their voters, sent
// NOTICE_DELAY_S after the publish.

/** Where a paid plan's emails link to (the app's PAGES_URL); null sends none. */
export type Notify = { pages: PagesSite } | null;

/** The most posts the dashboard lists. */
export const OWNER_POSTS_LIMIT = 500;

export type OwnerPost = {
  id: string;
  slug: string;
  title: string;
  bodyMd: string;
  tags: PostTag[];
  status: "draft" | "published";
  /** The first publish; kept when the post goes back to a draft. */
  publishedAt: Date | null;
  updatedAt: Date;
};

export type PostChange =
  | { ok: true; id: string; slug: string; jobIds: string[] }
  | { ok: false; error: "not_found" | "slug_taken" };

const columns = {
  id: changelogPost.id,
  slug: changelogPost.slug,
  title: changelogPost.title,
  bodyMd: changelogPost.bodyMd,
  tags: changelogPost.tags,
  status: changelogPost.status,
  publishedAt: changelogPost.publishedAt,
  updatedAt: changelogPost.updatedAt,
};

/** The project's posts: drafts first (last edited first), then published, newest first. */
export async function listPosts(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
): Promise<OwnerPost[]> {
  return db
    .select(columns)
    .from(changelogPost)
    .where(onBoardOf(workspaceId, projectId))
    .orderBy(
      sql`${changelogPost.status} = 'published'`,
      desc(changelogPost.publishedAt),
      desc(changelogPost.updatedAt),
      asc(changelogPost.id),
    )
    .limit(OWNER_POSTS_LIMIT);
}

export async function getPost(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  postId: string,
): Promise<OwnerPost | null> {
  const [row] = await db
    .select(columns)
    .from(changelogPost)
    .where(postOf(workspaceId, projectId, postId));
  return row ?? null;
}

/** A new draft; its address from the title unless one is given, made free if taken. */
export async function createPost(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  input: PostInput,
): Promise<PostChange> {
  return db.transaction(async (tx): Promise<PostChange> => {
    const [b] = await tx
      .select({ id: board.id })
      .from(board)
      .where(and(eq(board.workspaceId, workspaceId), eq(board.projectId, projectId)));
    if (!b) return { ok: false, error: "not_found" };
    const slug = input.slug || (await freeSlug(tx, workspaceId, b.id, postSlug(input.title)));
    const [row] = await tx
      .insert(changelogPost)
      .values({
        id: uuidv7(),
        workspaceId,
        boardId: b.id,
        slug,
        title: input.title,
        bodyMd: input.body,
        tags: input.tags,
      })
      .onConflictDoNothing()
      .returning({ id: changelogPost.id, slug: changelogPost.slug });
    if (!row) return { ok: false, error: "slug_taken" };
    await setPostIdeas(workspaceId, tx, { id: row.id, boardId: b.id }, input.ideaIds);
    return { ok: true, ...row, jobIds: [] };
  });
}

/**
 * Saves the post's title, body and tags, and its address while it was never published (a
 * published post's address stays: links to it keep working). A published post shows the
 * change from the rebuild queued here.
 */
export async function updatePost(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  postId: string,
  input: PostInput,
  notify: Notify,
): Promise<PostChange> {
  return db.transaction(async (tx): Promise<PostChange> => {
    const [found] = await tx
      .select({
        boardId: changelogPost.boardId,
        slug: changelogPost.slug,
        publishedAt: changelogPost.publishedAt,
        status: changelogPost.status,
      })
      .from(changelogPost)
      .where(postOf(workspaceId, projectId, postId))
      .for("update");
    if (!found) return { ok: false, error: "not_found" };
    const slug = found.publishedAt ? found.slug : input.slug || found.slug;
    const rows = await tx
      .update(changelogPost)
      .set({ title: input.title, bodyMd: input.body, tags: input.tags, slug })
      .where(
        and(
          postOf(workspaceId, projectId, postId),
          sql`not exists (select 1 from ${changelogPost} other where other.board_id = ${changelogPost.boardId} and other.slug = ${slug} and other.id <> ${postId})`,
        ),
      )
      .returning({ id: changelogPost.id });
    if (rows.length === 0) return { ok: false, error: "slug_taken" };
    await setPostIdeas(workspaceId, tx, { id: postId, boardId: found.boardId }, input.ideaIds);
    if (found.status !== "published") return { ok: true, id: postId, slug, jobIds: [] };
    // Ideas linked now are shipped and their voters emailed, as at the publish.
    const notices = await shipPostIdeas(workspaceId, tx, key, postId, notify);
    const jobIds = [...(await rebuild(tx, workspaceId, key, projectId)), ...notices];
    return { ok: true, id: postId, slug, jobIds };
  });
}

export type DraftPostChange =
  | { ok: true; id: string }
  | { ok: false; error: "not_found" | "published" };

/**
 * Saves a draft's title, body and tags, and refuses a published post (Phase 8b slice 4, the
 * MCP draft tools: editing a published post changes the public changelog and can email
 * voters, updatePost). Its address and idea links stay as they are; nothing is queued.
 */
export async function updatePostDraft(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  postId: string,
  input: Pick<PostInput, "title" | "body" | "tags">,
): Promise<DraftPostChange> {
  return db.transaction(async (tx): Promise<DraftPostChange> => {
    const [found] = await tx
      .select({ status: changelogPost.status })
      .from(changelogPost)
      .where(postOf(workspaceId, projectId, postId))
      .for("update");
    if (!found) return { ok: false, error: "not_found" };
    if (found.status === "published") return { ok: false, error: "published" };
    await tx
      .update(changelogPost)
      .set({ title: input.title, bodyMd: input.body, tags: input.tags })
      .where(postOf(workspaceId, projectId, postId));
    return { ok: true, id: postId };
  });
}

/**
 * Publishes the post (first publish dates it and sends it to webhooks, slice 10; each
 * publish from a draft starts the wait before emails), or takes it back to a draft (emails
 * still waiting are not sent).
 */
export async function setPostPublished(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  postId: string,
  published: boolean,
  notify: Notify = null,
): Promise<PostChange> {
  return db.transaction(async (tx): Promise<PostChange> => {
    const [row] = await tx
      .update(changelogPost)
      .set(
        published
          ? {
              status: "published",
              publishedAt: sql`coalesce(${changelogPost.publishedAt}, now())`,
              notifyAfter: sql`case when ${changelogPost.status} = 'draft'
                then now() + make_interval(secs => ${NOTICE_DELAY_S})
                else ${changelogPost.notifyAfter} end`,
            }
          : { status: "draft" },
      )
      .where(postOf(workspaceId, projectId, postId))
      .returning({
        id: changelogPost.id,
        slug: changelogPost.slug,
        publishedAt: changelogPost.publishedAt,
        // now() is the transaction's start: equal only when this publish set the date.
        first: sql<boolean>`${changelogPost.publishedAt} = now()`,
      });
    if (!row) return { ok: false, error: "not_found" };
    const notices = published ? await shipPostIdeas(workspaceId, tx, key, postId, notify) : [];
    const firstPublish =
      published && row.first && row.publishedAt
        ? await queueFeedbackWebhooks(tx, workspaceId, key, [
            { event: "feedback.post.published", subjectId: postId, subjectAt: row.publishedAt },
          ])
        : [];
    const jobIds = [
      ...(await rebuild(tx, workspaceId, key, projectId)),
      ...notices,
      ...firstPublish,
    ];
    return { ok: true, id: row.id, slug: row.slug, jobIds };
  });
}

/** Deletes the post for good; a published one leaves the changelog at the rebuild. */
export async function deletePost(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  postId: string,
): Promise<PostChange> {
  return db.transaction(async (tx): Promise<PostChange> => {
    const [row] = await tx
      .delete(changelogPost)
      .where(postOf(workspaceId, projectId, postId))
      .returning({ id: changelogPost.id, slug: changelogPost.slug, status: changelogPost.status });
    if (!row) return { ok: false, error: "not_found" };
    const jobIds = row.status === "published" ? await rebuild(tx, workspaceId, key, projectId) : [];
    return { ok: true, id: row.id, slug: row.slug, jobIds };
  });
}

/** Marks the project's changelog copy due and queues the board's rebuild at once. */
async function rebuild(
  tx: Tx,
  workspaceId: WorkspaceId,
  key: CryptoKey,
  projectId: string,
): Promise<string[]> {
  await tx
    .update(board)
    .set({ changelogDue: true })
    .where(and(eq(board.workspaceId, workspaceId), eq(board.projectId, projectId)));
  return queue(workspaceId, tx, key, projectId);
}

/** `base`, or `base-2`, `base-3`… when the board has it. */
async function freeSlug(tx: Tx, workspaceId: WorkspaceId, boardId: string, base: string) {
  const rows = await tx
    .select({ slug: changelogPost.slug })
    .from(changelogPost)
    .where(
      and(
        eq(changelogPost.workspaceId, workspaceId),
        eq(changelogPost.boardId, boardId),
        like(changelogPost.slug, `${base}%`),
      ),
    );
  const taken = new Set(rows.map((r) => r.slug));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

/** The posts of the project's board. */
export function onBoardOf(workspaceId: WorkspaceId, projectId: string) {
  return and(
    eq(changelogPost.workspaceId, workspaceId),
    sql`${changelogPost.boardId} in (select id from board where workspace_id = ${workspaceId} and project_id = ${projectId})`,
  );
}

function postOf(workspaceId: WorkspaceId, projectId: string, postId: string) {
  return and(onBoardOf(workspaceId, projectId), eq(changelogPost.id, postId));
}
