import { type EmailContent, escapeHtml } from "./magic-link.ts";

// The owner's emails about their month's responses (Phase 9 slice 5): at 80%, at 100%, and
// when their forms stopped accepting more. Plain HTML and text like the views notice; only
// numbers and plan names, nothing a visitor wrote.

const number = new Intl.NumberFormat("en-GB");

export function responsesNoticeEmail(input: {
  level: 80 | 100 | "stopped";
  used: number;
  limit: number;
  /** Kept back past a month's limit, over all months. */
  locked: number;
  planName: string;
  /** The plan above theirs; null on the largest, where a new month unlocks them. */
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
  const [used, limit, locked] = [input.used, input.limit, input.locked].map((n) =>
    number.format(n),
  );
  if (level === "stopped") {
    return {
      subject: "Your forms stopped accepting responses",
      lines: [
        `You have ${locked} locked responses, the most ${planName} keeps. Your forms and waitlists are closed to new ones.`,
        upgradeTo
          ? `Nothing is lost. Upgrade to ${upgradeTo} to unlock them and open your forms again.`
          : "Nothing is lost. Next month unlocks some of them and opens your forms again.",
      ],
    };
  }
  const later = upgradeTo ? `until you upgrade to ${upgradeTo}` : "until next month";
  if (level === 100) {
    return {
      subject: "You’ve reached this month’s responses",
      lines: [
        `You’ve had ${used} responses this month; ${planName} includes ${limit}.`,
        `Your forms stay open and we keep every new response, but those past ${limit} are locked ${later}.`,
      ],
    };
  }
  return {
    subject: "You’ve used 80% of this month’s responses",
    lines: [
      `You’ve had ${used} of the ${limit} responses ${planName} includes this month.`,
      `Past ${limit}, your forms stay open and we keep every new response, but they are locked ${later}.`,
    ],
  };
}
