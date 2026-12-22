import { type EmailContent, escapeHtml } from "./magic-link.ts";
import { oneLine } from "./response-digest.ts";

// The board's weekly email (Phase 7 slice 8): the week's new changelog posts and the ideas
// the person follows that moved, each linked. Fixed words around the owner's titles, each on
// one line and escaped; at most `postsNamed` posts and `ideasNamed` ideas, then "and N more"
// linking the changelog or the board. The unsubscribe link stops the project's updates (not
// confirmation links); it is also in the List-Unsubscribe headers.

type Linked = { title: string; url: string };

export function feedbackDigestEmail(input: {
  projectName: string;
  posts: readonly Linked[];
  /** `status` is the label the board shows: Planned, In progress, Shipped. */
  ideas: readonly (Linked & { status: string })[];
  changelogUrl: string;
  boardUrl: string;
  unsubscribeUrl: string;
  postsNamed: number;
  ideasNamed: number;
}): EmailContent {
  const name = oneLine(input.projectName, 80);
  const posts = input.posts.slice(0, input.postsNamed).map((p) => ({
    ...p,
    title: oneLine(p.title, 120),
  }));
  const ideas = input.ideas.slice(0, input.ideasNamed).map((i) => ({
    ...i,
    title: oneLine(i.title, 100),
  }));
  const morePosts = input.posts.length - posts.length;
  const moreIdeas = input.ideas.length - ideas.length;
  const footer = `You get this weekly because you follow ideas on the ${name} feedback board.`;
  const stop = `Unsubscribe from ${name}'s updates`;

  const text: string[] = [`This week on the ${name} feedback board.`];
  const html: string[] = [
    "<!doctype html>",
    '<html lang="en"><body>',
    `<p>${escapeHtml(`This week on the ${name} feedback board.`)}</p>`,
  ];
  if (posts.length > 0) {
    text.push("", "New posts:", ...posts.map((p) => `- ${p.title}: ${p.url}`));
    if (morePosts > 0) text.push(`- and ${morePosts} more: ${input.changelogUrl}`);
    html.push(
      "<p><strong>New posts</strong></p>",
      "<ul>",
      ...posts.map((p) => `<li><a href="${escapeHtml(p.url)}">${escapeHtml(p.title)}</a></li>`),
      ...(morePosts > 0
        ? [`<li><a href="${escapeHtml(input.changelogUrl)}">and ${morePosts} more</a></li>`]
        : []),
      "</ul>",
    );
  }
  if (ideas.length > 0) {
    text.push(
      "",
      "Ideas you follow:",
      ...ideas.map((i) => `- “${i.title}” is ${i.status}: ${i.url}`),
    );
    if (moreIdeas > 0) text.push(`- and ${moreIdeas} more: ${input.boardUrl}`);
    html.push(
      "<p><strong>Ideas you follow</strong></p>",
      "<ul>",
      ...ideas.map(
        (i) =>
          `<li><a href="${escapeHtml(i.url)}">${escapeHtml(i.title)}</a> is ${escapeHtml(i.status)}</li>`,
      ),
      ...(moreIdeas > 0
        ? [`<li><a href="${escapeHtml(input.boardUrl)}">and ${moreIdeas} more</a></li>`]
        : []),
      "</ul>",
    );
  }
  text.push("", `${footer} ${stop}: ${input.unsubscribeUrl}`);
  html.push(
    `<p style="color:#5c5a54">${escapeHtml(footer)} <a href="${escapeHtml(input.unsubscribeUrl)}">${escapeHtml(stop)}</a></p>`,
    "</body></html>",
  );
  return { subject: `${name}: this week's updates`, text: text.join("\n"), html: html.join("\n") };
}
