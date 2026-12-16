import { type EmailContent, escapeHtml } from "./magic-link.ts";

// An alert to Papertwig's own owner (ALERT_EMAIL), not to a customer: the billing check's
// findings (Phase 6 slice 5). Plain: a subject and a few lines, the same as text and HTML.
// Ids only, never a customer's name or email.

export function opsAlertEmail(input: { subject: string; lines: string[] }): EmailContent {
  return {
    subject: `[Papertwig] ${input.subject}`,
    text: input.lines.join("\n\n"),
    html: input.lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("\n"),
  };
}
