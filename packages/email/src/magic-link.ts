// The sign-in email. Plain HTML and text (owner chose no react-email for now). Email
// clients cannot read our theme tokens and strip most CSS, so the HTML stays unstyled.

export type EmailContent = { subject: string; text: string; html: string };

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c] ?? c);
}

export function magicLinkEmail(url: string): EmailContent {
  const link = escapeHtml(url);
  return {
    subject: "Your Papertwig sign-in link",
    text: [
      "Sign in to Papertwig:",
      "",
      url,
      "",
      "This link works once and expires in 10 minutes.",
      "If you did not ask for it, you can ignore this email.",
    ].join("\n"),
    html: [
      "<!doctype html>",
      '<html lang="en"><body>',
      "<p>Sign in to Papertwig:</p>",
      `<p><a href="${link}">Sign in</a></p>`,
      `<p>Or copy this link into your browser:<br>${link}</p>`,
      "<p>This link works once and expires in 10 minutes. If you did not ask for it, you can ignore this email.</p>",
      "</body></html>",
    ].join("\n"),
  };
}
