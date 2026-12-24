import { type EmailContent, escapeHtml } from "./magic-link.ts";
import { oneLine } from "./response-digest.ts";

// The two emails about one response (Phase 6 slice 4b; the thank-you's own text, DECISIONS
// 2026-12-25). Plain HTML and text like the daily summary. The owner's carries no answers: it
// links to the response in the dashboard, behind sign-in. The thank-you goes to an address any
// visitor can type, so it has answers only where the owner put them, and never as links.

/** "Email me on every response": to each of the workspace's owners. */
export function responseNotifyEmail(input: { formName: string; url: string }): EmailContent {
  const name = oneLine(input.formName, 80) || "Untitled form";
  const footer = "You get this because emails on every response are on for this form.";
  return {
    subject: `New response to ${name}`,
    text: [`Someone answered ${name}.`, "", `See the response: ${input.url}`, "", footer].join(
      "\n",
    ),
    html: [
      "<!doctype html>",
      '<html lang="en"><body>',
      `<p>Someone answered ${escapeHtml(name)}.</p>`,
      `<p><a href="${escapeHtml(input.url)}">See the response</a></p>`,
      `<p>${escapeHtml(footer)}</p>`,
      "</body></html>",
    ].join("\n"),
  };
}

/** Text with one look; the same shape as core's EmailRun. */
type Run = { text: string; bold?: true; italic?: true; link?: string };

/**
 * The thank-you to the address given in the form's Email question: the owner's subject and
 * lines, filled in (core thank-you.ts), then why it came. An empty line is a gap.
 */
export function thankYouEmail(input: {
  formName: string;
  subject: string;
  body: readonly (readonly Run[])[];
}): EmailContent {
  const name = oneLine(input.formName, 80) || "the form";
  const footer = `You got this because this address was entered on ${name}. If that wasn’t you, you can ignore it.`;
  return {
    subject: oneLine(input.subject, 200) || `Thanks for your response to ${name}`,
    text: [...input.body.map((l) => l.map(runText).join("")), "", footer].join("\n"),
    html: [
      "<!doctype html>",
      '<html lang="en"><body>',
      ...paragraphs(input.body).map((p) => `<p>${p.join("<br>")}</p>`),
      `<p style="color:#5c5a54">${escapeHtml(footer)}</p>`,
      "</body></html>",
    ].join("\n"),
  };
}

/** The sender as people see it: "Acme via Papertwig", at our own address. */
export function thankYouSender(name: string, from: string): string {
  const address = /<([^<>]+)>/.exec(from)?.[1] ?? from;
  // Letters, digits and a few marks only: the rest means something in an email header.
  const plain = oneLine(name.replace(/[^\p{L}\p{M}\p{N} .&'’_-]+/gu, " "), 60);
  // Nobody sends as us: a name with ours in it goes out under ours alone.
  if (!plain || /papertwig/i.test(plain)) return from;
  return `${plain} via Papertwig <${address}>`;
}

function paragraphs(body: readonly (readonly Run[])[]): string[][] {
  const out: string[][] = [[]];
  for (const line of body) {
    if (line.length === 0) out.push([]);
    else out.at(-1)?.push(line.map(runHtml).join(""));
  }
  return out.filter((p) => p.length > 0);
}

function runText({ text, link }: Run): string {
  return link && link !== text ? `${text} (${link})` : text;
}

function runHtml({ text, bold, italic, link }: Run): string {
  let html = escapeHtml(text).replaceAll("\n", "<br>");
  if (bold) html = `<strong>${html}</strong>`;
  if (italic) html = `<em>${html}</em>`;
  return link ? `<a href="${escapeHtml(link)}">${html}</a>` : html;
}
