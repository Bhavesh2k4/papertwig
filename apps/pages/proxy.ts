import { REQUEST_ID_HEADER, requestId } from "@papertwig/platform/request-id";
import { type NextRequest, NextResponse } from "next/server";
import { securityHeaders } from "@/lib/security-headers.ts";

// Gives every request an ID (cf-ray on Cloudflare, else a UUID). It is passed on as a
// request header, so server code and onRequestError can log it, and returned to the
// client, so a person reporting a problem can quote it. A client's own value is replaced.
// Then the security headers, per path (lib/security-headers.ts).
export function proxy(request: NextRequest): NextResponse {
  const id = requestId(request.headers);
  const headers = new Headers(request.headers);
  headers.set(REQUEST_ID_HEADER, id);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set(REQUEST_ID_HEADER, id);
  for (const [name, value] of Object.entries(securityHeaders(request.nextUrl.pathname))) {
    response.headers.set(name, value);
  }
  return response;
}
