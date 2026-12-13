// Headers on every pages response (security review, 2026-12-07), set by proxy.ts. No page
// may be framed, except embedded forms (Phase 5 slice 1): `/embed/<form>` may be framed by
// the sites its owner allows (`embedAncestors`, lib/embed-policy.ts: `*` when the owner
// lists none) and drops X-Frame-Options, which cannot name sites. Stored files set a
// stricter policy and referrer rule of their own (lib/files.ts), which these would replace.

const BASE = "base-uri 'self'; object-src 'none'";

export function securityHeaders(
  pathname: string,
  embedAncestors = "'none'",
): Record<string, string> {
  const embed = pathname.startsWith("/embed/");
  const headers: Record<string, string> = {
    "content-security-policy": `frame-ancestors ${embed ? embedAncestors : "'none'"}; ${BASE}`,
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
