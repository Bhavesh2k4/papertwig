import { type EmailContent, escapeHtml } from "./magic-link.ts";
import { oneLine } from "./response-digest.ts";

// The two emails about one response (Phase 6 slice 4b; DECISIONS 2026-12-17). Plain HTML and
// text like the daily summary. Neither carries an answer: the owner's links to the response
// in the dashboard, behind sign-in, and the thank-you goes to an address any visitor can
// type, so it holds only the form's name and the owner's own message (no web addresses,
// core ThankYouMessage), escaped.

/** "Email me on every response": to each of the workspace's owners. */
export function responseNotifyEmail(input: { formName: string; url: string }): EmailContent {
  const name = oneLine(input.formName, 80) || "Untitled form";
  const footer =
    "You get this because “Email me on every response” is on for this form. Each counts against your monthly emails; the daily summary does not.";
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

/** The thank-you to the address given in the form's Email question. */
export function thankYouEmail(input: { formName: string; message: string }): EmailContent {
  const name = oneLine(input.formName, 80) || "the form";
  const heading = `Thanks for your response to ${name}.`;
  const message = input.message.trim();
  const footer = `You got this because this address was entered on ${name}. If that wasn’t you, you can ignore it.`;
  return {
    subject: `Thanks for your response to ${name}`,
    text: [heading, ...(message ? ["", message] : []), "", footer].join("\n"),
    html: [
      "<!doctype html>",
      '<html lang="en"><body>',
      `<p>${escapeHtml(heading)}</p>`,
      ...(message ? [`<p>${message.split("\n").map(escapeHtml).join("<br>")}</p>`] : []),
      `<p style="color:#5c5a54">${escapeHtml(footer)}</p>`,
      "</body></html>",
    ].join("\n"),
  };
}
