import { type EmailContent, escapeHtml } from "./magic-link.ts";
import { oneLine } from "./response-digest.ts";

// The email that confirms a waitlist signup (Phase 4 slice 2). Fixed words: the only text
// that comes from the waitlist's owner is the form's name, on one line and escaped. The
// link goes to the confirm page on the project's own pages host.
export function waitlistVerifyEmail(input: { formName: string; url: string }): EmailContent {
  const name = oneLine(input.formName, 80);
  const link = escapeHtml(input.url);
  return {
    subject: `Confirm your email for ${name}`,
    text: [
      `You joined the ${name} waitlist. Confirm your email to keep your spot:`,
      "",
      input.url,
      "",
      "This link works once and expires in 7 days.",
      "If you did not join, you can ignore this email.",
    ].join("\n"),
    html: [
      "<!doctype html>",
      '<html lang="en"><body>',
      `<p>You joined the ${escapeHtml(name)} waitlist. Confirm your email to keep your spot:</p>`,
      `<p><a href="${link}">Confirm my email</a></p>`,
      `<p>Or copy this link into your browser:<br>${link}</p>`,
      "<p>This link works once and expires in 7 days. If you did not join, you can ignore this email.</p>",
      "</body></html>",
    ].join("\n"),
  };
}
