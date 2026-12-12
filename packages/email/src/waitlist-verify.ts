import { type EmailContent, escapeHtml } from "./magic-link.ts";
import { oneLine } from "./response-digest.ts";

// The email that confirms a waitlist signup (Phase 4 slice 2). Fixed words: the only text
// that comes from the waitlist's owner is the form's name, on one line and escaped. The
// link goes to the confirm page on the project's own pages host; once confirmed, the same
// link shows the person's place and own link (slice 5), so the email is worth keeping.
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
      "Confirm within 7 days. After that, this link shows your place on the waitlist and",
      "your own link to share, so keep this email. If you did not join, you can ignore it.",
    ].join("\n"),
    html: [
      "<!doctype html>",
      '<html lang="en"><body>',
      `<p>You joined the ${escapeHtml(name)} waitlist. Confirm your email to keep your spot:</p>`,
      `<p><a href="${link}">Confirm my email</a></p>`,
      `<p>Or copy this link into your browser:<br>${link}</p>`,
      "<p>Confirm within 7 days. After that, this link shows your place on the waitlist and your own link to share, so keep this email. If you did not join, you can ignore it.</p>",
      "</body></html>",
    ].join("\n"),
  };
}
