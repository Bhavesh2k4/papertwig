import type { OwnerPost } from "@papertwig/db/changelog";
import type { OwnerIdea } from "@papertwig/db/feedback";
import type { OwnerTestimonial } from "@papertwig/db/testimonial";
import { describe, expect, it } from "vitest";
import { ideaOut, POST_BODY_MAX, pageOf, postOut, responseOut, testimonialOut } from "./shape.ts";

// What the read tools hand an AI app (Phase 8b slice 3): visitors' words always wrapped,
// personal data only with the responses scope, testimonial authors once approved.

const AT = new Date("2026-12-23T10:00:00Z");
const wrapped = (text: string) => ({ kind: "visitor_content", text, truncated: false });

const idea: OwnerIdea = {
  id: "i1",
  title: "Dark mode",
  details: "Please\u202e",
  status: "open",
  statusChangedAt: null,
  categoryId: null,
  categoryName: null,
  authorName: "Eve",
  authorEmail: "eve@example.test",
  createdAt: AT,
  votes: 3,
  mergedInto: null,
  comments: 0,
  reported: 0,
};

const testimonial: OwnerTestimonial = {
  id: "t1",
  rating: 5,
  text: "Great",
  authorName: "Ada",
  authorRole: "CTO",
  post: {
    platform: "x",
    url: "https://x.com/a/status/1",
    postedOn: "2026-12-01",
    handle: "@ada",
    verified: false,
    gone: null,
  },
  video: null,
  buyer: { email: "ada@example.test", purchase: "paid" },
  hasAvatar: false,
  status: "pending",
  source: "form",
  tags: [],
  createdAt: AT,
};

describe("pageOf", () => {
  it("gives the page and the next offset, null on the last page", () => {
    expect(pageOf([1, 2, 3, 4, 5], 0, 2)).toEqual({ items: [1, 2], next: 2 });
    expect(pageOf([1, 2, 3, 4, 5], 4, 2)).toEqual({ items: [5], next: null });
    expect(pageOf([1, 2], 2, 2)).toEqual({ items: [], next: null });
    expect(pageOf([1, 2], 9, 2)).toEqual({ items: [], next: null });
  });
});

describe("ideaOut", () => {
  it("wraps the idea's words and strips format characters", () => {
    const out = ideaOut(idea, false);
    expect(out.title).toEqual(wrapped("Dark mode"));
    expect(out.details).toEqual(wrapped("Please"));
    expect(out).not.toHaveProperty("author");
  });

  it("names the author only with the responses scope", () => {
    expect(ideaOut(idea, true).author).toEqual({
      name: wrapped("Eve"),
      email: wrapped("eve@example.test"),
    });
  });
});

describe("testimonialOut", () => {
  it("leaves out a pending testimonial's author and handle without the responses scope", () => {
    const out = testimonialOut(testimonial, false);
    expect(out.author).toBeNull();
    expect(out.post).not.toHaveProperty("handle");
    expect(out.text).toEqual(wrapped("Great"));
  });

  it("shows the author once approved, or with the responses scope", () => {
    const approved = testimonialOut({ ...testimonial, status: "approved" }, false);
    expect(approved.author).toEqual({ name: wrapped("Ada"), role: wrapped("CTO") });
    expect(approved.post?.handle).toEqual(wrapped("@ada"));
    expect(testimonialOut(testimonial, true).author?.name).toEqual(wrapped("Ada"));
  });

  it("never gives the email a customer paid with", () => {
    expect(JSON.stringify(testimonialOut(testimonial, true))).not.toContain("ada@example.test");
  });
});

describe("a Verified post", () => {
  it("says so, and why one is on no wall", () => {
    const post = { ...testimonial.post, platform: "bluesky", url: "https://bsky.app/a" } as const;
    const of = (gone: "deleted" | null) =>
      testimonialOut(
        {
          ...testimonial,
          post: { ...post, postedOn: "2026-12-01", handle: null, verified: true, gone },
        },
        true,
      ).post;
    expect(of(null)).toMatchObject({ verified: true });
    expect(of(null)).not.toHaveProperty("gone");
    expect(of("deleted")).toMatchObject({ verified: true, gone: "deleted" });
  });
});

describe("postOut", () => {
  const post: OwnerPost = {
    id: "p1",
    slug: "shipped",
    title: "Shipped",
    bodyMd: "",
    tags: [],
    status: "published",
    publishedAt: AT,
    updatedAt: AT,
  };

  it("keeps a body up to the cap whole", () => {
    const out = postOut({ ...post, bodyMd: "a".repeat(POST_BODY_MAX) });
    expect(out.truncated).toBe(false);
    expect(out.bodyMarkdown).toHaveLength(POST_BODY_MAX);
  });

  it("cuts a longer body by characters, never inside one", () => {
    const out = postOut({ ...post, bodyMd: "😀".repeat(POST_BODY_MAX + 1) });
    expect(out.truncated).toBe(true);
    expect(Array.from(out.bodyMarkdown)).toHaveLength(POST_BODY_MAX);
  });
});

describe("responseOut", () => {
  it("leaves out unanswered questions and wraps every answer", () => {
    expect(
      responseOut({ id: "r1", createdAt: AT }, [
        { question: "Name", text: "Ann" },
        { question: "Phone", text: "" },
      ]),
    ).toEqual({
      id: "r1",
      submittedAt: AT.toISOString(),
      answers: [{ question: "Name", answer: wrapped("Ann") }],
    });
  });
});
