import { type EmailContent, escapeHtml, SUPPORT_EMAIL } from "./magic-link.ts";

// The owner's emails about their month's responses (Phase 9 slice 5): at 80%, at 100%, and
// when their forms stopped accepting more. Plain HTML and text like the views notice; only
// numbers and plan names, nothing a visitor wrote.

const number = new Intl.NumberFormat("en-GB");

export function responsesNoticeEmail(input: {
  level: 80 | 100 | "stopped";
  used: number;
  limit: number;
  /** Past the limit: locked over all months, or on the largest plan this month's, shown. */
  extra: number;
  planName: string;
  /** The plan above theirs, which unlocks them; null on the largest, which locks none. */
  upgradeTo: string | null;
  /** The app's Plan page. */
  planUrl: string;
}): EmailContent {
  const { subject, lines } = wording(input);
  const link = input.upgradeTo ? `Upgrade to ${input.upgradeTo}` : "See your usage";
  const footer = "You get this because you own the workspace. Counts are checked hourly.";
  return {
    subject,
    text: [...lines, "", `${link}: ${input.planUrl}`, "", footer].join("\n"),
    html: [
      "<!doctype html>",
      '<html lang="en"><body>',
      ...lines.map((l) => `<p>${escapeHtml(l)}</p>`),
      `<p><a href="${escapeHtml(input.planUrl)}">${escapeHtml(link)}</a></p>`,
      `<p>${footer}</p>`,
      "</body></html>",
    ].join("\n"),
  };
}

function wording(input: Parameters<typeof responsesNoticeEmail>[0]) {
  const { level, planName, upgradeTo } = input;
  const [used, limit, extra] = [input.used, input.limit, input.extra].map((n) => number.format(n));
  const contact = `Need this many every month? Write to ${SUPPORT_EMAIL} for custom pricing.`;
  if (level === "stopped") {
    return {
      subject: "Your forms stopped accepting responses",
      lines: upgradeTo
        ? [
            `You have ${extra} locked responses, the most ${planName} keeps. Your forms and waitlists are closed to new ones.`,
            `Nothing is lost. Upgrade to ${upgradeTo} to unlock them and open your forms again.`,
          ]
        : [
            `You’ve had ${used} responses this month, the most ${planName} takes. Your forms and waitlists are closed to new ones until next month.`,
            `Nothing is lost, and you can see every response. ${contact}`,
          ],
    };
  }
  if (level === 100) {
    return {
      subject: "You’ve reached this month’s responses",
      lines: [
        `You’ve had ${used} responses this month; ${planName} includes ${limit}.`,
        upgradeTo
          ? `Your forms stay open and we keep every new response, but those past ${limit} are locked until you upgrade to ${upgradeTo}.`
          : `Your forms stay open and you see every new response as usual. Emails on every response stop until next month. ${contact}`,
      ],
    };
  }
  return {
    subject: "You’ve used 80% of this month’s responses",
    lines: [
      `You’ve had ${used} of the ${limit} responses ${planName} includes this month.`,
      upgradeTo
        ? `Past ${limit}, your forms stay open and we keep every new response, but they are locked until you upgrade to ${upgradeTo}.`
        : `Past ${limit}, your forms stay open and you see every new response as usual. Emails on every response stop until next month. ${contact}`,
    ],
  };
}
