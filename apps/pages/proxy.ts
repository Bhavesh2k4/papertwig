import { REQUEST_ID_HEADER, requestId } from "@papertwig/platform/request-id";
import { type NextRequest, NextResponse } from "next/server";

// On every pages response, as on the app (security review, 2026-12-07). No page may be
// framed until embeds (Phase 5) add their own routes with their own policy.
const SECURITY_HEADERS = {
  "content-security-policy": "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-content-type-options": "nosniff",
} as const;

const FILE_OWN_HEADERS = new Set(["content-security-policy", "referrer-policy"]);

// Gives every request an ID (cf-ray on Cloudflare, else a UUID). It is passed on as a
// request header, so server code and onRequestError can log it, and returned to the
// client, so a person reporting a problem can quote it. A client's own value is replaced.
export function proxy(request: NextRequest): NextResponse {
  const id = requestId(request.headers);
  const headers = new Headers(request.headers);
  headers.set(REQUEST_ID_HEADER, id);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set(REQUEST_ID_HEADER, id);
  // Stored files set a stricter policy of their own (lib/files.ts); this one would replace it.
  const own = request.nextUrl.pathname.startsWith("/files/") ? FILE_OWN_HEADERS : new Set();
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (!own.has(name)) response.headers.set(name, value);
  }
  return response;
}
