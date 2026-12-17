import { type EmailContent, escapeHtml } from "./magic-link.ts";
import { oneLine } from "./response-digest.ts";

// The invite to a workspace (Phase 6b slice 3b). Fixed words: the workspace's and the
// inviter's names come from people, so each is one line and escaped. The link opens the
// invite page in the app, which asks the person to sign in with this address.
export function inviteEmail(input: {
  workspaceName: string;
  inviterName: string;
  url: string;
}): EmailContent {
  const workspace = oneLine(input.workspaceName, 80);
  const inviter = oneLine(input.inviterName, 80);
  const link = escapeHtml(input.url);
  return {
    subject: `${inviter} invited you to ${workspace} on Papertwig`,
    text: [
      `${inviter} invited you to work in ${workspace} on Papertwig.`,
      "",
      "Open this link to join. Sign in with this email address; if you're new, that makes your account.",
      "",
      input.url,
      "",
      "The link works once, for 7 days. If you weren't expecting this, you can ignore it.",
    ].join("\n"),
    html: [
      "<!doctype html>",
      '<html lang="en"><body>',
      `<p>${escapeHtml(inviter)} invited you to work in ${escapeHtml(workspace)} on Papertwig.</p>`,
      `<p><a href="${link}">Join ${escapeHtml(workspace)}</a></p>`,
      `<p>Or copy this link into your browser:<br>${link}</p>`,
      "<p>Sign in with this email address; if you're new, that makes your account. The link works once, for 7 days. If you weren't expecting this, you can ignore it.</p>",
      "</body></html>",
    ].join("\n"),
  };
}
