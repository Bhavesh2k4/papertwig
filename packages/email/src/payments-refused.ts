import { type EmailContent, escapeHtml } from "./magic-link.ts";
import { oneLine } from "./response-digest.ts";

// The owners' email when their payment provider stops accepting the key behind "Verified
// purchase" (Phase 10): the marks stay a week, then come off the walls.

export function paymentsRefusedEmail(input: {
  project: string;
  /** "Stripe". */
  provider: string;
  days: number;
  /** Where a new key goes. */
  url: string;
}): EmailContent {
  const project = oneLine(input.project, 60);
  const lines = [
    `${input.provider} no longer accepts the key you gave us for ${project}, so we can’t check who has paid.`,
    `If it isn’t replaced within ${input.days} days, “Verified purchase” comes off your walls. The testimonials stay.`,
  ];
  const link = "Add a new key";
  const footer = "You get this because you own the workspace.";
  return {
    subject: `${input.provider} stopped accepting your key`,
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
