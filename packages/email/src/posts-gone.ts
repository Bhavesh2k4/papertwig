import { type EmailContent, escapeHtml } from "./magic-link.ts";
import { oneLine } from "./response-digest.ts";

// The owners' email when a Verified post came off a project's walls (Phase 10): it was
// deleted, changed or hidden on its platform. Names the project only: not the author, and
// none of the words, which may be why they deleted it.

export function postsGoneEmail(input: {
  project: string;
  count: number;
  /** The project's approved testimonials, where these come first. */
  url: string;
}): EmailContent {
  const { count } = input;
  const project = oneLine(input.project, 60);
  const one = count === 1;
  const lines = [
    one
      ? `A Bluesky post in ${project} is gone or was changed, so we took it off your walls.`
      : `${count} Bluesky posts in ${project} are gone or were changed, so we took them off your walls.`,
    one
      ? "It’s still in your testimonials, for you to delete. If the post comes back as it was, so will the testimonial."
      : "They’re still in your testimonials, for you to delete. If a post comes back as it was, so will the testimonial.",
  ];
  const link = one ? "See the testimonial" : "See the testimonials";
  const footer = "You get this because you own the workspace. Verified posts are checked daily.";
  return {
    subject: one
      ? "A testimonial came off your walls"
      : `${count} testimonials came off your walls`,
    text: [...lines, "", `${link}: ${input.url}`, "", footer].join("\n"),
    html: [
      "<!doctype html>",
      '<html lang="en"><body>',
      ...lines.map((l) => `<p>${escapeHtml(l)}</p>`),
      `<p><a href="${escapeHtml(input.url)}">${link}</a></p>`,
      `<p>${footer}</p>`,
      "</body></html>",
    ].join("\n"),
  };
}
