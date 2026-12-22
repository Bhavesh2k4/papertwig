import { describe, expect, it } from "vitest";
import { feedbackWebhookBody, type WebhookIdea } from "./feedback-webhook.ts";
import { WebhookFeedbackPayload } from "./outbox.ts";

const project = { id: "p1", slug: "acme", name: "Acme" };
const at = new Date("2026-12-22T10:00:00.000Z");
const idea: WebhookIdea = {
  id: "i1",
  title: "Export to CSV",
  details: "From the board",
  status: "planned",
  category: { id: "c1", name: "Data" },
  votes: 3,
  url: "https://acme.papertwig.link/feedback/i1",
  createdAt: new Date("2026-12-01T09:00:00.000Z"),
  author: { name: "Ana", email: "ana@example.com" },
};

const parse = (body: string) => JSON.parse(body);

describe("feedbackWebhookBody", () => {
  it("names the event, when it happened and the project, like a form response's", () => {
    const body = parse(feedbackWebhookBody({ event: "feedback.idea.created", at, project, idea }));
    expect(body).toEqual({
      type: "feedback.idea.created",
      timestamp: "2026-12-22T10:00:00.000Z",
      data: { project, idea: { ...idea, createdAt: "2026-12-01T09:00:00.000Z" } },
    });
  });

  it("gives a status change's before and after", () => {
    const body = parse(
      feedbackWebhookBody({
        event: "feedback.idea.status_changed",
        at,
        project,
        idea,
        from: "open",
        to: "planned",
      }),
    );
    expect(body.type).toBe("feedback.idea.status_changed");
    expect(body.data).toMatchObject({ from: "open", to: "planned", idea: { id: "i1" } });
  });

  it("gives a comment with its idea and author", () => {
    const body = parse(
      feedbackWebhookBody({
        event: "feedback.comment.created",
        at,
        project,
        idea: { id: "i1", title: "Export to CSV", url: null },
        comment: {
          id: "m1",
          body: "Yes please",
          createdAt: at,
          author: { name: null, email: "bo@example.com" },
        },
      }),
    );
    expect(body.data).toEqual({
      project,
      idea: { id: "i1", title: "Export to CSV", url: null },
      comment: {
        id: "m1",
        body: "Yes please",
        createdAt: "2026-12-22T10:00:00.000Z",
        author: { name: null, email: "bo@example.com" },
      },
    });
  });

  it("gives a post's Markdown, link, tags and shipped ideas", () => {
    const body = parse(
      feedbackWebhookBody({
        event: "feedback.post.published",
        at,
        project,
        post: {
          id: "s1",
          title: "Export is here",
          slug: "export",
          url: "https://acme.papertwig.link/changelog/export",
          tags: ["new"],
          body: "**Download** your ideas.",
          publishedAt: at,
          ideaIds: ["i1"],
        },
      }),
    );
    expect(body.data.post).toEqual({
      id: "s1",
      title: "Export is here",
      slug: "export",
      url: "https://acme.papertwig.link/changelog/export",
      tags: ["new"],
      body: "**Download** your ideas.",
      publishedAt: "2026-12-22T10:00:00.000Z",
      ideaIds: ["i1"],
    });
  });
});

describe("WebhookFeedbackPayload", () => {
  const event = {
    event: "feedback.idea.status_changed",
    subjectId: "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b",
    subjectAt: "2026-12-22T10:00:00.000Z",
    detail: { from: "open", to: "shipped" },
  };

  it("takes up to 25 known events", () => {
    expect(WebhookFeedbackPayload.safeParse({ events: [event] }).success).toBe(true);
    expect(
      WebhookFeedbackPayload.safeParse({ events: Array.from({ length: 26 }, () => event) }).success,
    ).toBe(false);
    expect(WebhookFeedbackPayload.safeParse({ events: [] }).success).toBe(false);
    expect(
      WebhookFeedbackPayload.safeParse({ events: [{ ...event, event: "form.response.created" }] })
        .success,
    ).toBe(false);
    expect(
      WebhookFeedbackPayload.safeParse({ events: [{ ...event, detail: { from: "x", to: "y" } }] })
        .success,
    ).toBe(false);
  });
});
