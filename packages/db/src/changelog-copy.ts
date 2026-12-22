import { CHANGELOG_SNAPSHOT_POSTS, type ChangelogSnapshot } from "@papertwig/core/changelog";
import { PUBLIC_IDEA_STATUSES } from "@papertwig/core/feedback";
import { renderMarkdown } from "@papertwig/core/markdown";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { Db, Tx } from "./outbox.ts";
import { boardOfSlug, queueBoardSnapshots } from "./public-board.ts";
import { board, changelogPost, changelogPostIdea, idea } from "./schema/feedback.ts";

// The KV copy of a board's changelog (Phase 7 slice 6; ARCHITECTURE.md, Feedback board),
// built from Postgres: its newest published posts, each rendered once to safe HTML (core
// markdown.ts). Not a tenant repository: the workspace comes from the board being rebuilt
// (an outbox row) or from the host's project. The owner's changes mark the board
// (`changelog_due`); its next rebuild writes this copy and clears the mark, so a vote's
// rebuild never rewrites the changelog.

/** The copy as it is now. */
export async function buildChangelog(
  db: Db | Tx,
  ws: string,
  boardId: string,
): Promise<ChangelogSnapshot> {
  const rows = await db
    .select({
      id: changelogPost.id,
      slug: changelogPost.slug,
      title: changelogPost.title,
      bodyMd: changelogPost.bodyMd,
      tags: changelogPost.tags,
      publishedAt: changelogPost.publishedAt,
      updatedAt: changelogPost.updatedAt,
    })
    .from(changelogPost)
    .where(
      and(
        eq(changelogPost.workspaceId, ws),
        eq(changelogPost.boardId, boardId),
        eq(changelogPost.status, "published"),
      ),
    )
    .orderBy(desc(changelogPost.publishedAt), desc(changelogPost.id))
    .limit(CHANGELOG_SNAPSHOT_POSTS);
  const shipped = await postIdeas(
    db,
    ws,
    rows.map((r) => r.id),
  );
  return {
    v: 1,
    posts: rows.map(({ bodyMd, publishedAt, updatedAt, ...p }) => {
      const ideas = shipped.get(p.id);
      return {
        ...p,
        html: renderMarkdown(bodyMd),
        // Published rows always have it (a database check); updatedAt stands in otherwise.
        publishedAt: (publishedAt ?? updatedAt).toISOString(),
        updatedAt: updatedAt.toISOString(),
        ...(ideas ? { ideas } : {}),
      };
    }),
    builtAt: new Date().toISOString(),
  };
}

/** The ideas each post shipped (slice 7) that are still on the board, by title. */
async function postIdeas(
  db: Db | Tx,
  ws: string,
  postIds: string[],
): Promise<Map<string, { id: string; title: string }[]>> {
  const found = new Map<string, { id: string; title: string }[]>();
  if (postIds.length === 0) return found;
  const rows = await db
    .select({ postId: changelogPostIdea.postId, id: idea.id, title: idea.title })
    .from(changelogPostIdea)
    .innerJoin(idea, and(eq(idea.workspaceId, ws), eq(idea.id, changelogPostIdea.ideaId)))
    .where(
      and(
        eq(changelogPostIdea.workspaceId, ws),
        inArray(changelogPostIdea.postId, postIds),
        inArray(idea.status, [...PUBLIC_IDEA_STATUSES]),
      ),
    )
    .orderBy(asc(idea.title), asc(idea.id));
  for (const r of rows) {
    const list = found.get(r.postId) ?? [];
    list.push({ id: r.id, title: r.title });
    found.set(r.postId, list);
  }
  return found;
}

/**
 * The newest published post that shipped each idea of the board (slice 7), for the idea's
 * "Shipped in" link on the board.
 */
export async function shippedInPosts(
  db: Db | Tx,
  ws: string,
  boardId: string,
): Promise<Map<string, { slug: string; title: string }>> {
  const rows = await db
    .selectDistinctOn([changelogPostIdea.ideaId], {
      ideaId: changelogPostIdea.ideaId,
      slug: changelogPost.slug,
      title: changelogPost.title,
    })
    .from(changelogPostIdea)
    .innerJoin(
      changelogPost,
      and(eq(changelogPost.workspaceId, ws), eq(changelogPost.id, changelogPostIdea.postId)),
    )
    .where(
      and(
        eq(changelogPostIdea.workspaceId, ws),
        eq(changelogPost.boardId, boardId),
        eq(changelogPost.status, "published"),
      ),
    )
    .orderBy(changelogPostIdea.ideaId, sql`${changelogPost.publishedAt} desc`);
  return new Map(rows.map((r) => [r.ideaId, { slug: r.slug, title: r.title }]));
}

/**
 * For the board.snapshot job: when the board's changelog is due, clears the mark and
 * returns the copy to write; undefined when nothing changed.
 */
export async function takeDueChangelog(
  tx: Tx,
  ws: string,
  boardId: string,
): Promise<ChangelogSnapshot | undefined> {
  const [due] = await tx
    .update(board)
    .set({ changelogDue: false })
    .where(and(eq(board.workspaceId, ws), eq(board.id, boardId), eq(board.changelogDue, true)))
    .returning({ id: board.id });
  return due ? buildChangelog(tx, ws, boardId) : undefined;
}

/**
 * The changelog of the board at `projectSlug`, read from the database: the pages Worker's
 * fallback when its KV copy is missing. Null when there is no board.
 */
export async function readChangelogOfSlug(
  db: Db,
  projectSlug: string,
): Promise<{ boardId: string; workspaceId: string; copy: ChangelogSnapshot } | null> {
  return db.transaction(async (tx) => {
    const found = await boardOfSlug(tx, projectSlug);
    if (!found) return null;
    const copy = await buildChangelog(tx, found.workspaceId, found.boardId);
    return { boardId: found.boardId, workspaceId: found.workspaceId, copy };
  });
}

/**
 * The pages Worker found no KV copy of the changelog: marks it due and queues the board's
 * rebuild, unless one is waiting already (it then writes this copy too).
 */
export async function queueChangelogRebuild(
  db: Db,
  key: CryptoKey,
  found: { boardId: string; workspaceId: string },
): Promise<string[]> {
  return db.transaction(async (tx) => {
    await tx
      .update(board)
      .set({ changelogDue: true })
      .where(and(eq(board.workspaceId, found.workspaceId), eq(board.id, found.boardId)));
    return queueBoardSnapshots(tx, key, eq(board.id, found.boardId));
  });
}
