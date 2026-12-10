import { type EmailContent, escapeHtml } from "./magic-link.ts";

// The owners' daily summary of new responses (Phase 3 slice 9). Plain HTML and text like
// the sign-in email. Only form names, counts and links: never answers, which stay in the
// dashboard behind sign-in. Form names are the owner's text, so they are escaped in the
// HTML and kept to one short line each.

const NAME_MAX = 60;
/** Forms listed by name; the rest are summed up as "and N more forms". */
export const DIGEST_FORMS_MAX = 20;

/** `value` on one line, without control characters, cut at `max` characters. */
export function oneLine(value: string, max: number): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are the point
  const flat = value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").trim();
  const chars = Array.from(flat.replace(/\s+/g, " "));
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : chars.join("");
}

const responses = (n: number) => (n === 1 ? "1 new response" : `${n} new responses`);

export function responseDigestEmail(input: {
  total: number;
  /** Most responses first. `url` is the form's responses in the dashboard. */
  forms: { name: string; count: number; url: string }[];
  /** The dashboard, for forms beyond DIGEST_FORMS_MAX. */
  dashboardUrl: string;
}): EmailContent {
  const shown = input.forms.slice(0, DIGEST_FORMS_MAX).map((f) => ({
    name: oneLine(f.name, NAME_MAX) || "Untitled form",
    count: f.count,
    url: f.url,
  }));
  const more = input.forms.length - shown.length;
  const moreLine = more === 1 ? "and 1 more form" : `and ${more} more forms`;
  const dashboard = escapeHtml(input.dashboardUrl);
  return {
    subject: `Your daily summary: ${responses(input.total)}`,
    text: [
      `${responses(input.total)} since your last summary:`,
      "",
      ...shown.map((f) => `${f.name}: ${f.count}\n${f.url}`),
      ...(more > 0 ? [`${moreLine}: ${input.dashboardUrl}`] : []),
      "",
      "You get this daily summary because you own the workspace.",
    ].join("\n"),
    html: [
      "<!doctype html>",
      '<html lang="en"><body>',
      `<p>${responses(input.total)} since your last summary:</p>`,
      "<ul>",
      ...shown.map(
        (f) => `<li><a href="${escapeHtml(f.url)}">${escapeHtml(f.name)}</a>: ${f.count}</li>`,
      ),
      ...(more > 0 ? [`<li><a href="${dashboard}">${moreLine}</a></li>`] : []),
      "</ul>",
      "<p>You get this daily summary because you own the workspace.</p>",
      "</body></html>",
    ].join("\n"),
  };
}
