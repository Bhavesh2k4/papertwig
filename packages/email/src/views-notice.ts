import { type EmailContent, escapeHtml } from "./magic-link.ts";

// The owners' notice at 80% and 100% of the month's page views (Phase 6 slice 4b). Plain
// HTML and text like the daily summary. Pages are never blocked, so it says so; the link
// goes to the Plan page. Only numbers and the plan's name: nothing a visitor wrote.

const number = new Intl.NumberFormat("en-GB");

export function viewsNoticeEmail(input: {
  level: 80 | 100;
  used: number;
  limit: number;
  planName: string;
  /** The app's Plan page. */
  planUrl: string;
}): EmailContent {
  const used = number.format(input.used);
  const limit = number.format(input.limit);
  const subject =
    input.level === 100
      ? "You’ve reached this month’s page views"
      : "You’ve used 80% of this month’s page views";
  const lines =
    input.level === 100
      ? [
          `Your pages have had about ${used} views this month, past the ${limit} that ${input.planName} includes.`,
          "Nothing is blocked: your forms and pages keep working. If this happens most months, a bigger plan fits better.",
        ]
      : [
          `Your pages have had about ${used} of the ${limit} views ${input.planName} includes this month.`,
          "Nothing is blocked past the limit: your forms and pages keep working.",
        ];
  const footer = "You get this because you own the workspace. Counts are updated hourly.";
  return {
    subject,
    text: [...lines, "", `See your usage and plans: ${input.planUrl}`, "", footer].join("\n"),
    html: [
      "<!doctype html>",
      '<html lang="en"><body>',
      ...lines.map((l) => `<p>${escapeHtml(l)}</p>`),
      `<p><a href="${escapeHtml(input.planUrl)}">See your usage and plans</a></p>`,
      `<p>${footer}</p>`,
      "</body></html>",
    ].join("\n"),
  };
}
