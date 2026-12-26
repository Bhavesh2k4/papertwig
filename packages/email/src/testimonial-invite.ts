import { type EmailContent, escapeHtml } from "./magic-link.ts";
import { oneLine } from "./response-digest.ts";

// The email that asks a customer for a testimonial, and its one reminder (Phase 10; core
// testimonial-invite.ts): the owner's message as plain text, a link of the customer's own to
// the page, and a way to stop. It comes from our address, so no other link is in it.

export function testimonialInviteEmail(input: {
  project: string;
  /** The owner's words; a new line is a new line. */
  message: string;
  reminder: boolean;
  url: string;
  unsubscribeUrl: string;
}): EmailContent {
  const project = oneLine(input.project, 60);
  const lead = input.reminder ? ["A reminder, in case you missed this:"] : [];
  const link = "Write a testimonial";
  const footer = `${project} asked us to send you this, as one of their customers.`;
  const stop = `Unsubscribe from ${project}’s requests`;
  const paragraphs = input.message.split(/\n{2,}/).map((p) => p.trim());
  return {
    subject: `${input.reminder ? "Reminder: would" : "Would"} you leave ${project} a testimonial?`,
    text: [
      ...lead.flatMap((l) => [l, ""]),
      input.message,
      "",
      `${link}: ${input.url}`,
      "",
      footer,
      `${stop}: ${input.unsubscribeUrl}`,
    ].join("\n"),
    html: [
      "<!doctype html>",
      '<html lang="en"><body>',
      ...[...lead, ...paragraphs]
        .filter((p) => p !== "")
        .map((p) => `<p>${escapeHtml(p).replaceAll("\n", "<br>")}</p>`),
      `<p><a href="${escapeHtml(input.url)}">${link}</a></p>`,
      `<p style="color:#5c5a54">${escapeHtml(footer)} <a href="${escapeHtml(input.unsubscribeUrl)}">${escapeHtml(stop)}</a></p>`,
      "</body></html>",
    ].join("\n"),
  };
}
