import { type EmailContent, escapeHtml } from "./magic-link.ts";
import { oneLine } from "./response-digest.ts";

/** The code a form's visitor types to confirm their email (core email-code.ts). */
export function emailCodeEmail(input: {
  formName: string;
  code: string;
  minutes: number;
}): EmailContent {
  const name = oneLine(input.formName, 80);
  const lasts = `It works for ${input.minutes} minutes. If you did not ask for it, you can ignore this email.`;
  return {
    subject: `${input.code} is your code for ${name}`,
    text: [`Your code for ${name}:`, "", input.code, "", lasts].join("\n"),
    html: [
      "<!doctype html>",
      '<html lang="en"><body>',
      `<p>Your code for ${escapeHtml(name)}:</p>`,
      `<p style="font-size:28px;font-weight:600;letter-spacing:4px">${escapeHtml(input.code)}</p>`,
      `<p>${lasts}</p>`,
      "</body></html>",
    ].join("\n"),
  };
}
