import type { PostTag } from "./changelog.ts";
import type { IdeaStatus } from "./feedback.ts";

// The bodies of Acorn Feedback's webhooks (Phase 7 slice 10; ARCHITECTURE.md, Outgoing
// webhooks). Shaped like a form response's (core webhook.ts): `type`, `timestamp` (when it
// happened) and `data`, which names the project, so one endpoint can take several
// projects' events. Links go to the project's pages host. They go to the owner's own server,
// so authors' names and addresses are in them, as in an export; never a list of voters.

export type WebhookProject = { id: string; slug: string; name: string };
export type WebhookAuthor = { name: string | null; email: string } | null;

/** An idea as it is when sent. `url` is its public page, null while it is not on the board. */
export type WebhookIdea = {
  id: string;
  title: string;
  details: string;
  status: IdeaStatus;
  category: { id: string; name: string } | null;
  votes: number;
  url: string | null;
  createdAt: Date;
  author: WebhookAuthor;
};

export type FeedbackWebhook =
  | { event: "feedback.idea.created"; at: Date; project: WebhookProject; idea: WebhookIdea }
  | {
      event: "feedback.idea.status_changed";
      at: Date;
      project: WebhookProject;
      idea: WebhookIdea;
      from: IdeaStatus;
      to: IdeaStatus;
    }
  | {
      event: "feedback.comment.created";
      at: Date;
      project: WebhookProject;
      idea: Pick<WebhookIdea, "id" | "title" | "url">;
      comment: { id: string; body: string; createdAt: Date; author: WebhookAuthor };
    }
  | {
      event: "feedback.post.published";
      at: Date;
      project: WebhookProject;
      post: {
        id: string;
        title: string;
        slug: string;
        url: string;
        tags: PostTag[];
        /** The post as written, in Markdown. */
        body: string;
        publishedAt: Date;
        ideaIds: string[];
      };
    };

function idea(i: WebhookIdea) {
  return { ...i, createdAt: i.createdAt.toISOString() };
}

function data(w: FeedbackWebhook): Record<string, unknown> {
  switch (w.event) {
    case "feedback.idea.created":
      return { idea: idea(w.idea) };
    case "feedback.idea.status_changed":
      return { idea: idea(w.idea), from: w.from, to: w.to };
    case "feedback.comment.created":
      return {
        idea: w.idea,
        comment: { ...w.comment, createdAt: w.comment.createdAt.toISOString() },
      };
    case "feedback.post.published":
      return { post: { ...w.post, publishedAt: w.post.publishedAt.toISOString() } };
  }
}

/** The JSON body of one feedback webhook. */
export function feedbackWebhookBody(w: FeedbackWebhook): string {
  return JSON.stringify({
    type: w.event,
    timestamp: w.at.toISOString(),
    data: { project: w.project, ...data(w) },
  });
}
