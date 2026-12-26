import { type VisitorContent, visitorContent } from "@papertwig/core/mcp";
import type { OwnerPost } from "@papertwig/db/changelog";
import type { OwnerComment } from "@papertwig/db/comment-owner";
import type { OwnerIdea } from "@papertwig/db/feedback";
import type { IdeaVoter } from "@papertwig/db/idea-owner";
import type { OwnerTestimonial } from "@papertwig/db/testimonial";
import type { WaitlistRow } from "@papertwig/db/waitlist-owner";

// How the read tools turn repository rows into what an AI app gets (Phase 8b slice 3).
// Everything a visitor wrote (answers, ideas, comments, testimonials, names, emails, file
// names) is wrapped as visitor content; what the owner wrote (questions, posts, replies,
// tags) is plain. Personal data (names, emails, voters) only when `personal` (the
// `responses` scope); testimonial authors without it only once approved, which is public.

const vc = (text: string): VisitorContent => visitorContent(text);
const vcOrNull = (text: string | null): VisitorContent | null => (text === null ? null : vc(text));

/** The most characters of a changelog post's body a list returns (one post: all of it). */
export const POST_BODY_MAX = 4_000;

/** A page of `rows` from `offset`: the items and the offset of the next page, or null. */
export function pageOf<T>(rows: readonly T[], offset: number, limit: number) {
  const items = rows.slice(offset, offset + limit);
  return { items, next: offset + limit < rows.length ? offset + limit : null };
}

/** A note an answer carries when it left personal data out. */
export const NEEDS_RESPONSES = "Names and email addresses need the `responses` scope.";

export function ideaOut(idea: OwnerIdea, personal: boolean) {
  return {
    id: idea.id,
    title: vc(idea.title),
    details: vc(idea.details),
    status: idea.status,
    category: idea.categoryName,
    votes: idea.votes,
    createdAt: idea.createdAt.toISOString(),
    mergedInto: idea.mergedInto
      ? { id: idea.mergedInto.id, title: vc(idea.mergedInto.title) }
      : null,
    reportedComments: idea.reported,
    ...(personal
      ? { author: { name: vcOrNull(idea.authorName), email: vcOrNull(idea.authorEmail) } }
      : {}),
  };
}

export function commentOut(comment: OwnerComment, personal: boolean) {
  return {
    id: comment.id,
    body: vc(comment.body),
    confirmed: comment.confirmed,
    hidden: comment.hidden,
    reports: comment.reports,
    createdAt: comment.createdAt.toISOString(),
    ...(personal ? { author: { name: vcOrNull(comment.name), email: vc(comment.email) } } : {}),
  };
}

export function voterOut(voter: IdeaVoter) {
  return {
    name: vcOrNull(voter.name),
    email: vc(voter.email),
    confirmed: voter.confirmed,
    votedAt: voter.votedAt.toISOString(),
  };
}

export function postOut(post: OwnerPost, max = POST_BODY_MAX) {
  const chars = Array.from(post.bodyMd);
  const truncated = chars.length > max;
  return {
    id: post.id,
    slug: post.slug,
    title: post.title,
    status: post.status,
    tags: post.tags,
    publishedAt: post.publishedAt?.toISOString() ?? null,
    updatedAt: post.updatedAt.toISOString(),
    bodyMarkdown: truncated ? chars.slice(0, max).join("") : post.bodyMd,
    truncated,
  };
}

export function testimonialOut(t: OwnerTestimonial, personal: boolean) {
  const showAuthor = personal || t.status === "approved";
  return {
    id: t.id,
    text: vc(t.text),
    rating: t.rating,
    status: t.status,
    source: t.source,
    tags: t.tags,
    createdAt: t.createdAt.toISOString(),
    video: t.video,
    post: t.post
      ? {
          platform: t.post.platform,
          url: t.post.url,
          postedOn: t.post.postedOn,
          verified: t.post.verified,
          ...(t.post.gone ? { gone: t.post.gone } : {}),
          ...(showAuthor ? { handle: vcOrNull(t.post.handle) } : {}),
        }
      : null,
    author: showAuthor ? { name: vc(t.authorName), role: vcOrNull(t.authorRole) } : null,
  };
}

export function memberOut(row: WaitlistRow) {
  return {
    email: vc(row.email),
    confirmed: row.verifiedAt !== null,
    place: row.position,
    joinedAt: row.joinedAt.toISOString(),
    referrals: row.counted,
    referralsToConfirm: row.pending,
  };
}

/** One response: each answered question's label and the answer as visitor content. */
export function responseOut(
  row: { id: string; createdAt: Date },
  answers: readonly { question: string; text: string }[],
) {
  return {
    id: row.id,
    submittedAt: row.createdAt.toISOString(),
    answers: answers
      .filter((a) => a.text !== "")
      .map((a) => ({ question: a.question, answer: vc(a.text) })),
  };
}
