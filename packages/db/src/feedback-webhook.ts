import { FEEDBACK_EVENTS_PER_JOB, type FeedbackWebhookEvent } from "@papertwig/core";
import { type IdeaStatus, PUBLIC_IDEA_STATUSES } from "@papertwig/core/feedback";
import type {
  FeedbackWebhook,
  WebhookAuthor,
  WebhookIdea,
  WebhookProject,
} from "@papertwig/core/feedback-webhook";
import { type PagesSite, pagesHost } from "@papertwig/core/pages-url";
import type { FeedbackEventName } from "@papertwig/core/webhook-rules";
import { and, arrayOverlaps, asc, eq, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { type Db, insertResolvedOutbox, type Tx } from "./outbox.ts";
import {
  board,
  changelogPost,
  changelogPostIdea,
  comment,
  idea,
  ideaCategory,
  vote,
  voter,
} from "./schema/feedback.ts";
import { project } from "./schema/project.ts";
import { webhookDelivery, webhookEndpoint } from "./schema/webhook.ts";
import { olderActiveEndpoints } from "./webhook.ts";

// Acorn Feedback's webhooks (Phase 7 slice 10; ARCHITECTURE.md, Outgoing webhooks), for the
// pages, app and jobs Workers. Not a tenant repository: the workspace comes from the row the
// event changed (the host's project, the signed-in workspace) or from the outbox or delivery
// row, never from request input. Every statement after that is scoped by it. Over 300
// lines: queueing, fan-out and the read of each event's row stay together, one module.

/** One event, as the code that made it knows it. */
export type FeedbackEvent = {
  event: FeedbackEventName;
  subjectId: string;
  subjectAt: Date;
  detail?: FeedbackWebhookEvent["detail"];
};

/** An idea's status change, as webhooks get it. */
export function statusChange(
  ideaId: string,
  at: Date,
  from: IdeaStatus,
  to: IdeaStatus,
): FeedbackEvent {
  return {
    event: "feedback.idea.status_changed",
    subjectId: ideaId,
    subjectAt: at,
    detail: { from, to },
  };
}

/**
 * Writes `webhook.feedback` jobs for `events`, in the caller's transaction, when the
 * workspace has an active endpoint for one of them; their ids to enqueue after commit.
 * Workspaces without one write nothing. The plan is checked when sending.
 */
export async function queueFeedbackWebhooks(
  tx: Tx,
  workspaceId: string,
  key: CryptoKey,
  events: FeedbackEvent[],
): Promise<string[]> {
  if (events.length === 0) return [];
  const names = [...new Set(events.map((e) => e.event))];
  const [wanted] = await tx
    .select({ id: webhookEndpoint.id })
    .from(webhookEndpoint)
    .where(
      and(
        eq(webhookEndpoint.workspaceId, workspaceId),
        eq(webhookEndpoint.active, true),
        arrayOverlaps(webhookEndpoint.events, names),
      ),
    )
    .limit(1);
  if (!wanted) return [];
  const ids: string[] = [];
  for (let i = 0; i < events.length; i += FEEDBACK_EVENTS_PER_JOB) {
    const chunk: FeedbackWebhookEvent[] = events
      .slice(i, i + FEEDBACK_EVENTS_PER_JOB)
      .map(({ event, subjectId, subjectAt, detail }) => ({
        event,
        subjectId,
        subjectAt: subjectAt.toISOString(),
        ...(detail ? { detail } : {}),
      }));
    const job = await insertResolvedOutbox(workspaceId, tx, key, "webhook.feedback", {
      events: chunk,
    });
    ids.push(job.id);
  }
  return ids;
}

/**
 * One pending delivery of each event per active endpoint that lists it, among the oldest
 * `limit` active ones of the account (as for responses, webhook-delivery.ts). Running it
 * twice adds nothing. Returns how many were added.
 */
export async function fanOutFeedbackWebhooks(
  tx: Tx,
  workspaceId: string,
  events: FeedbackEvent[],
  limit: number,
): Promise<number> {
  if (limit <= 0 || events.length === 0) return 0;
  const endpoints = await tx
    .select({ id: webhookEndpoint.id, events: webhookEndpoint.events })
    .from(webhookEndpoint)
    .where(
      and(
        eq(webhookEndpoint.workspaceId, workspaceId),
        eq(webhookEndpoint.active, true),
        lt(olderActiveEndpoints, limit),
      ),
    )
    .orderBy(asc(webhookEndpoint.createdAt), asc(webhookEndpoint.id));
  const rows = events.flatMap((e) =>
    endpoints
      .filter((endpoint) => endpoint.events.includes(e.event))
      .map((endpoint) => ({
        id: uuidv7(),
        workspaceId,
        endpointId: endpoint.id,
        event: e.event,
        subjectId: e.subjectId,
        subjectAt: e.subjectAt,
        detail: e.detail ?? null,
        nextAttemptAt: sql`now()`,
      })),
  );
  if (rows.length === 0) return 0;
  const added = await tx
    .insert(webhookDelivery)
    .values(rows)
    .onConflictDoNothing({
      target: [
        webhookDelivery.endpointId,
        webhookDelivery.event,
        webhookDelivery.subjectId,
        webhookDelivery.subjectAt,
      ],
    })
    .returning({ id: webhookDelivery.id });
  return added.length;
}

// --- Reading an event as it is now, to send it ------------------------------------------

type Site = { site: PagesSite };

const ideaColumns = {
  id: idea.id,
  title: idea.title,
  details: idea.details,
  status: idea.status,
  createdAt: idea.createdAt,
  categoryId: ideaCategory.id,
  categoryName: ideaCategory.name,
  authorName: voter.name,
  authorEmail: voter.emailNormalised,
  projectId: project.id,
  projectSlug: project.slug,
  projectName: project.name,
};

/** The idea with its project, category and author; null when it was deleted. */
async function readIdea(db: Db, workspaceId: string, ideaId: string, { site }: Site) {
  const [row] = await db
    .select({
      ...ideaColumns,
      votes: sql<number>`(select count(*)::int from ${vote} v where v.workspace_id = ${workspaceId} and v.idea_id = ${idea.id} and v.confirmed_at is not null)`,
    })
    .from(idea)
    .innerJoin(board, and(eq(board.workspaceId, idea.workspaceId), eq(board.id, idea.boardId)))
    .innerJoin(
      project,
      and(eq(project.workspaceId, board.workspaceId), eq(project.id, board.projectId)),
    )
    .leftJoin(
      ideaCategory,
      and(eq(ideaCategory.workspaceId, idea.workspaceId), eq(ideaCategory.id, idea.categoryId)),
    )
    .leftJoin(voter, and(eq(voter.workspaceId, idea.workspaceId), eq(voter.id, idea.authorVoterId)))
    .where(and(eq(idea.workspaceId, workspaceId), eq(idea.id, ideaId)));
  if (!row) return null;
  const origin = `${site.protocol}//${pagesHost(site, row.projectSlug)}`;
  const projectOf: WebhookProject = {
    id: row.projectId,
    slug: row.projectSlug,
    name: row.projectName,
  };
  const out: WebhookIdea = {
    id: row.id,
    title: row.title,
    details: row.details,
    status: row.status,
    category:
      row.categoryId && row.categoryName ? { id: row.categoryId, name: row.categoryName } : null,
    votes: row.votes,
    url: PUBLIC_IDEA_STATUSES.includes(row.status) ? `${origin}/feedback/${row.id}` : null,
    createdAt: row.createdAt,
    author: authorOf(row.authorName, row.authorEmail),
  };
  return { project: projectOf, idea: out };
}

function authorOf(name: string | null, email: string | null): WebhookAuthor {
  return email === null ? null : { name, email };
}

async function readComment(db: Db, workspaceId: string, commentId: string, site: Site) {
  const [row] = await db
    .select({
      id: comment.id,
      ideaId: comment.ideaId,
      body: comment.body,
      createdAt: comment.createdAt,
      authorName: voter.name,
      authorEmail: voter.emailNormalised,
    })
    .from(comment)
    .innerJoin(
      voter,
      and(eq(voter.workspaceId, comment.workspaceId), eq(voter.id, comment.voterId)),
    )
    .where(
      and(
        eq(comment.workspaceId, workspaceId),
        eq(comment.id, commentId),
        isNotNull(comment.confirmedAt),
        isNull(comment.hiddenAt),
      ),
    );
  if (!row) return null;
  const found = await readIdea(db, workspaceId, row.ideaId, site);
  if (!found) return null;
  return { row, ...found };
}

async function readPost(db: Db, workspaceId: string, postId: string, { site }: Site) {
  const [row] = await db
    .select({
      id: changelogPost.id,
      title: changelogPost.title,
      slug: changelogPost.slug,
      tags: changelogPost.tags,
      body: changelogPost.bodyMd,
      publishedAt: changelogPost.publishedAt,
      projectId: project.id,
      projectSlug: project.slug,
      projectName: project.name,
    })
    .from(changelogPost)
    .innerJoin(
      board,
      and(eq(board.workspaceId, changelogPost.workspaceId), eq(board.id, changelogPost.boardId)),
    )
    .innerJoin(
      project,
      and(eq(project.workspaceId, board.workspaceId), eq(project.id, board.projectId)),
    )
    .where(
      and(
        eq(changelogPost.workspaceId, workspaceId),
        eq(changelogPost.id, postId),
        eq(changelogPost.status, "published"),
      ),
    );
  if (!row?.publishedAt) return null;
  const ideas = await db
    .select({ id: changelogPostIdea.ideaId })
    .from(changelogPostIdea)
    .where(
      and(eq(changelogPostIdea.workspaceId, workspaceId), eq(changelogPostIdea.postId, postId)),
    )
    .orderBy(asc(changelogPostIdea.ideaId));
  const origin = `${site.protocol}//${pagesHost(site, row.projectSlug)}`;
  return {
    project: { id: row.projectId, slug: row.projectSlug, name: row.projectName },
    post: {
      id: row.id,
      title: row.title,
      slug: row.slug,
      url: `${origin}/changelog/${row.slug}`,
      tags: row.tags,
      body: row.body,
      publishedAt: row.publishedAt,
      ideaIds: ideas.map((i) => i.id),
    },
  };
}

/**
 * A feedback delivery's event as it is now, for its body; null when its idea, comment or
 * post is gone: deleted, a comment hidden (or never shown), a post taken back to a draft.
 */
export async function readFeedbackWebhook(
  db: Db,
  workspaceId: string,
  site: PagesSite,
  d: FeedbackEvent,
): Promise<FeedbackWebhook | null> {
  const at = d.subjectAt;
  switch (d.event) {
    case "feedback.idea.created": {
      const found = await readIdea(db, workspaceId, d.subjectId, { site });
      return found && { event: d.event, at, project: found.project, idea: found.idea };
    }
    case "feedback.idea.status_changed": {
      const found = await readIdea(db, workspaceId, d.subjectId, { site });
      if (!found || !d.detail) return null;
      return { event: d.event, at, project: found.project, idea: found.idea, ...d.detail };
    }
    case "feedback.comment.created": {
      const found = await readComment(db, workspaceId, d.subjectId, { site });
      if (!found) return null;
      const { row } = found;
      return {
        event: d.event,
        at,
        project: found.project,
        idea: { id: found.idea.id, title: found.idea.title, url: found.idea.url },
        comment: {
          id: row.id,
          body: row.body,
          createdAt: row.createdAt,
          author: authorOf(row.authorName, row.authorEmail),
        },
      };
    }
    case "feedback.post.published": {
      const found = await readPost(db, workspaceId, d.subjectId, { site });
      return found && { event: d.event, at, ...found };
    }
  }
}
