import { type EmailContent, escapeHtml } from "./magic-link.ts";
import { oneLine } from "./response-digest.ts";

// The email that confirms a vote or a comment on a feedback board (Phase 7 slices 1b and
// 4). Fixed words: the only text that comes from the board's owner is the project's name,
// on one line and escaped. The link opens the confirm page on the project's pages host; it
// confirms everything this address sent that is waiting, and that browser is remembered.
const WORDS = {
  vote: {
    subject: "Confirm your vote on",
    did: "voted on",
    confirm: "Confirm your email to count your vote:",
    button: "Confirm my vote",
    after: "so votes from it count at once. If you did not vote,",
  },
  comment: {
    subject: "Confirm your comment on",
    did: "commented on",
    confirm: "Confirm your email to post your comment:",
    button: "Post my comment",
    after: "so votes and comments from it count at once. If you did not comment,",
  },
} as const;

export function boardVerifyEmail(input: {
  projectName: string;
  url: string;
  kind?: "vote" | "comment";
}): EmailContent {
  const words = WORDS[input.kind ?? "vote"];
  const name = oneLine(input.projectName, 80);
  const link = escapeHtml(input.url);
  const after = `Confirm within 7 days. The browser you open it in will be remembered, ${words.after} you can ignore this email.`;
  return {
    subject: `${words.subject} ${name}`,
    text: [
      `You ${words.did} the ${name} feedback board. ${words.confirm}`,
      "",
      input.url,
      "",
      after,
    ].join("\n"),
    html: [
      "<!doctype html>",
      '<html lang="en"><body>',
      `<p>You ${words.did} the ${escapeHtml(name)} feedback board. ${words.confirm}</p>`,
      `<p><a href="${link}">${words.button}</a></p>`,
      `<p>Or copy this link into your browser:<br>${link}</p>`,
      `<p>${after}</p>`,
      "</body></html>",
    ].join("\n"),
  };
}
