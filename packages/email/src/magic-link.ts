// The sign-in email, to the owner's design (docs/design/ui-refresh/signin-email.html).
// Hand-written HTML (no react-email; DECISIONS 2026-12-14, sign-in email): tables and
// inline styles, because email clients drop most CSS. They cannot read our theme either,
// so the colours below are copies of packages/ui/theme.css, and fonts are the system's
// (Gmail ignores web fonts). The logo and clock are PNGs attached inline (Gmail shows no
// SVG); being inside the email, they show wherever it was sent from.

import { EMAIL_IMAGES } from "./images.ts";

/** An image inside the email, shown where the HTML says `cid:<contentId>`. */
export type InlineImage = {
  filename: string;
  content: string;
  contentType: "image/png";
  contentId: string;
};

export type EmailContent = {
  subject: string;
  text: string;
  html: string;
  attachments?: InlineImage[];
};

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

// Where people can write to us. Receiving mail there is set up later (Cloudflare Email
// Routing on papertwig.com; PROGRESS, open items).
export const SUPPORT_EMAIL = "support@papertwig.com";

// Copies of theme.css tokens (email cannot use CSS variables).
const C = {
  page: "#f1ede2", // --muted
  card: "#ffffff", // --card
  paper: "#fcfaf3", // --background
  ink: "#0b0b0c", // --foreground
  quiet: "#5c5a54", // --muted-foreground
  edge: "#e4dfd2", // --border
  onInk: "#ffffff", // --primary-foreground
} as const;

const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace";

export const MAGIC_LINK_SUBJECT = "Sign in to Papertwig";
export const MAGIC_LINK_PREVIEW = "Your one-time sign-in link.";

export type MagicLinkInput = {
  /** The sign-in link. */
  url: string;
  /** The address the email goes to, named in the footer. */
  to: string;
  /** How long the link works (core MAGIC_LINK_MINUTES). */
  minutes: number;
};

type ImageName = keyof typeof EMAIL_IMAGES;

function inline(name: ImageName): InlineImage {
  return {
    filename: `${name}.png`,
    content: EMAIL_IMAGES[name].png,
    contentType: "image/png",
    contentId: name,
  };
}

export function magicLinkEmail(input: MagicLinkInput): EmailContent {
  const expires = `Expires in ${input.minutes} minutes`;
  const sentTo = `This email was sent to ${input.to} because someone asked to sign in to Papertwig.`;
  return {
    subject: MAGIC_LINK_SUBJECT,
    text: [
      "Sign in to Papertwig",
      "",
      "Open the link below to sign in. If you're new, this also creates your account.",
      "",
      input.url,
      "",
      `${expires}.`,
      "",
      "Didn't ask for this link? You can safely ignore this email.",
      "",
      "--",
      sentTo,
      `Papertwig · ${SUPPORT_EMAIL}`,
    ].join("\n"),
    html: magicLinkHtml(input, expires, sentTo),
    attachments: [inline("logo"), inline("logoMuted"), inline("clock")],
  };
}

function magicLinkHtml(input: MagicLinkInput, expires: string, sentTo: string): string {
  const link = escapeHtml(input.url);
  const img = (name: ImageName, alt: string, style: string) => {
    const { width, height } = EMAIL_IMAGES[name];
    return `<img src="cid:${name}" width="${width}" height="${height}" alt="${alt}" style="display:block;border:0;outline:none;${style}">`;
  };
  const text = (size: string, extra = "") =>
    `font-family:${SANS};font-size:${size};color:${C.quiet};${extra}`;
  // Zero-width fillers keep clients from pulling body text into the inbox preview.
  const fill = "&#847;&zwnj;&nbsp;".repeat(40);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${MAGIC_LINK_SUBJECT}</title>
<style>
@media (max-width:620px){
  .pt-card{padding:32px 24px 28px !important;border-radius:20px !important}
  .pt-h1{font-size:28px !important}
}
</style>
</head>
<body style="margin:0;padding:0;background:${C.page}">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${MAGIC_LINK_PREVIEW}${fill}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.page}">
<tr><td align="center" style="padding:40px 12px 48px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px">
<tr><td class="pt-card" style="background:${C.card};border:1px solid ${C.edge};border-radius:24px;padding:44px 44px 40px">
${img("logo", "Papertwig", `color:${C.ink};font-family:${SANS};font-size:18px;line-height:26px;font-weight:800`)}
<h1 class="pt-h1" style="margin:40px 0 0;font-family:${SANS};font-size:34px;line-height:1.1;font-weight:800;letter-spacing:-1px;color:${C.ink}">${MAGIC_LINK_SUBJECT}</h1>
<p style="margin:12px 0 28px;${text("16px", "line-height:1.6")}">Click the button below to sign in. If you’re new, this also creates your account.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td align="center" bgcolor="${C.ink}" style="border-radius:12px;background:${C.ink}">
<a href="${link}" style="display:block;padding:17px 20px;font-family:${SANS};font-size:16px;line-height:18px;font-weight:600;color:${C.onInk};text-decoration:none;border-radius:12px">Sign in to Papertwig&nbsp;&rarr;</a>
</td></tr>
</table>
<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:16px auto 0">
<tr>
<td style="padding-right:6px;vertical-align:middle">${img("clock", "", "")}</td>
<td style="vertical-align:middle;${text("13px", "line-height:18px")}">${expires}</td>
</tr>
</table>
<div style="height:1px;line-height:1px;font-size:1px;background:${C.edge};margin:32px 0 24px">&nbsp;</div>
<p style="margin:0 0 10px;${text("14px", "line-height:1.5")}">Button not working? Paste this link into your browser:</p>
<div style="padding:12px 14px;border-radius:12px;background:${C.paper};border:1px solid ${C.edge};font-family:${MONO};font-size:12.5px;line-height:20px;word-break:break-all">
<a href="${link}" style="color:${C.ink};text-decoration:underline">${link}</a>
</div>
<div style="margin-top:24px;padding:14px 16px;border-radius:12px;background:${C.paper}">
<p style="margin:0;${text("13.5px", "line-height:1.55")}">Didn’t ask for this link? You can safely ignore this email.</p>
</div>
</td></tr>
<tr><td align="center" style="padding:28px 8px 0;${text("12.5px", "line-height:1.6")}">
${img("logoMuted", "Papertwig", `margin:0 auto 8px;color:${C.quiet};font-family:${SANS};font-size:12px;line-height:16px;font-weight:800`)}
<div>${escapeHtml(sentTo)}</div>
<div>Papertwig · <a href="mailto:${SUPPORT_EMAIL}" style="color:${C.quiet};text-decoration:underline">${SUPPORT_EMAIL}</a></div>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
