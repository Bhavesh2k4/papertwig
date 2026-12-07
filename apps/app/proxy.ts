import { REQUEST_ID_HEADER, requestId } from "@papertwig/platform/request-id";
import { type NextRequest, NextResponse } from "next/server";

// On every app response (security review, 2026-12-07). No page of the app may be framed
// (ARCHITECTURE security checklist); the CSP also stops <base> and plugin tricks. It has
// no form-action: Chrome applies that to the redirect after a form post, which would block
// the /sign-in/google hop to accounts.google.com. A script-src policy needs nonces through
// vinext's inline RSC scripts and is not done yet (DECISIONS).
const SECURITY_HEADERS = {
  "content-security-policy": "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-content-type-options": "nosniff",
} as const;

// Gives every request an ID (cf-ray on Cloudflare, else a UUID). It is passed on as a
// request header, so server code and onRequestError can log it, and returned to the
// client, so a person reporting a problem can quote it. A client's own value is replaced.
export function proxy(request: NextRequest): NextResponse {
  const id = requestId(request.headers);
  const headers = new Headers(request.headers);
  headers.set(REQUEST_ID_HEADER, id);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set(REQUEST_ID_HEADER, id);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) response.headers.set(name, value);
  return response;
}
