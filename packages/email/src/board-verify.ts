import { type EmailContent, escapeHtml } from "./magic-link.ts";
import { oneLine } from "./response-digest.ts";

// The email that confirms a vote on a feedback board (Phase 7 slice 1b). Fixed words: the
// only text that comes from the board's owner is the project's name, on one line and
// escaped. The link opens the confirm page on the project's pages host; it counts every
// vote this address made and is waiting, and that browser is then remembered.
export function boardVerifyEmail(input: { projectName: string; url: string }): EmailContent {
  const name = oneLine(input.projectName, 80);
  const link = escapeHtml(input.url);
  return {
    subject: `Confirm your vote on ${name}`,
    text: [
      `You voted on the ${name} feedback board. Confirm your email to count your vote:`,
      "",
      input.url,
      "",
      "Confirm within 7 days. The browser you open it in will be remembered, so votes from",
      "it count at once. If you did not vote, you can ignore this email.",
    ].join("\n"),
    html: [
      "<!doctype html>",
      '<html lang="en"><body>',
      `<p>You voted on the ${escapeHtml(name)} feedback board. Confirm your email to count your vote:</p>`,
      `<p><a href="${link}">Confirm my vote</a></p>`,
      `<p>Or copy this link into your browser:<br>${link}</p>`,
      "<p>Confirm within 7 days. The browser you open it in will be remembered, so votes from it count at once. If you did not vote, you can ignore this email.</p>",
      "</body></html>",
    ].join("\n"),
  };
}
