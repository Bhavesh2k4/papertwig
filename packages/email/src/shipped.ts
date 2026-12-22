import { type EmailContent, escapeHtml } from "./magic-link.ts";
import { oneLine } from "./response-digest.ts";

// The email a changelog post sends to the voters of the ideas it shipped (Phase 7 slice 7).
// Fixed words around the owner's text: the project's name, the post's title and the
// ideas' titles, each on one line and escaped. The unsubscribe link stops the project's
// updates (not confirmation links); it is also in the List-Unsubscribe headers.

/** Ideas named in one email; any more are "and N more". */
const IDEAS_NAMED = 5;

function ideasLine(ideas: readonly string[]): string {
  const named = ideas.slice(0, IDEAS_NAMED).map((t) => `“${oneLine(t, 100)}”`);
  const more = ideas.length - named.length;
  const list =
    named.length <= 1 ? (named[0] ?? "") : `${named.slice(0, -1).join(", ")} and ${named.at(-1)}`;
  return more > 0 ? `${named.join(", ")} and ${more} more` : list;
}

export function shippedEmail(input: {
  projectName: string;
  postTitle: string;
  ideas: readonly string[];
  postUrl: string;
  unsubscribeUrl: string;
}): EmailContent {
  const name = oneLine(input.projectName, 80);
  const post = oneLine(input.postTitle, 120);
  const ideas = ideasLine(input.ideas);
  const one = input.ideas.length === 1;
  const subject =
    one && input.ideas[0] ? `${name}: ${oneLine(input.ideas[0], 100)} shipped` : `${name}: ${post}`;
  const said = ideas
    ? `You voted for ${ideas} on the ${name} feedback board. ${one ? "It's" : "They're"} here.`
    : `An idea you voted for on the ${name} feedback board is here.`;
  const footer = `You get this because you voted on the ${name} feedback board.`;
  const postLink = escapeHtml(input.postUrl);
  const stopLink = escapeHtml(input.unsubscribeUrl);
  return {
    subject,
    text: [
      said,
      "",
      `${post}:`,
      input.postUrl,
      "",
      `${footer} Unsubscribe from ${name}'s updates: ${input.unsubscribeUrl}`,
    ].join("\n"),
    html: [
      "<!doctype html>",
      '<html lang="en"><body>',
      `<p>${escapeHtml(said)}</p>`,
      `<p><a href="${postLink}">Read “${escapeHtml(post)}”</a></p>`,
      `<p style="color:#5c5a54">${escapeHtml(footer)} <a href="${stopLink}">Unsubscribe from ${escapeHtml(name)}'s updates</a></p>`,
      "</body></html>",
    ].join("\n"),
  };
}

/** One-click unsubscribe (RFC 8058): mail clients post to the link. */
export function unsubscribeHeaders(url: string): Record<string, string> {
  return {
    "List-Unsubscribe": `<${url}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}
