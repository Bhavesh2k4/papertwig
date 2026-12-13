// Headers on every pages response (security review, 2026-12-07), set by proxy.ts. No page
// may be framed, except embedded forms (Phase 5 slice 1): `/embed/<form>` is framed by
// customers' own sites, which we cannot list, so any site may frame it and it drops
// X-Frame-Options (which cannot say "anyone"). Stored files set a stricter policy and
// referrer rule of their own (lib/files.ts), which these would replace.

const BASE = "base-uri 'self'; object-src 'none'";

export function securityHeaders(pathname: string): Record<string, string> {
  const embed = pathname.startsWith("/embed/");
  const headers: Record<string, string> = {
    "content-security-policy": `frame-ancestors ${embed ? "*" : "'none'"}; ${BASE}`,
    "x-frame-options": "DENY",
    "referrer-policy": "strict-origin-when-cross-origin",
    "x-content-type-options": "nosniff",
  };
  if (embed) delete headers["x-frame-options"];
  if (pathname.startsWith("/files/")) {
    delete headers["content-security-policy"];
    delete headers["referrer-policy"];
  }
  return headers;
}
