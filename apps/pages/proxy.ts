import { log } from "@papertwig/platform/log";
import { REQUEST_ID_HEADER, requestId } from "@papertwig/platform/request-id";
import { type NextRequest, NextResponse } from "next/server";
import { embedAncestors, embedSlug } from "@/lib/embed-policy.ts";
import { loadPublishedForm } from "@/lib/published-form.ts";
import { securityHeaders } from "@/lib/security-headers.ts";
import { withPagesDb } from "@/lib/server.ts";

// Gives every request an ID (cf-ray on Cloudflare, else a UUID). It is passed on as a
// request header, so server code and onRequestError can log it, and returned to the
// client, so a person reporting a problem can quote it. A client's own value is replaced.
// Then the security headers, per path (lib/security-headers.ts); an embedded form's
// allowed sites are looked up here, since a page cannot set its own headers.
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const id = requestId(request.headers);
  const headers = new Headers(request.headers);
  headers.set(REQUEST_ID_HEADER, id);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set(REQUEST_ID_HEADER, id);
  const path = request.nextUrl.pathname;
  const slug = embedSlug(path);
  const ancestors =
    slug === null
      ? undefined
      : await embedAncestors(
          () => withPagesDb((db) => loadPublishedForm(db, request.headers.get("host"), slug)),
          (err) =>
            log.error("embed.policy", {
              requestId: id,
              error: err instanceof Error ? err.message : "unknown",
            }),
        );
  for (const [name, value] of Object.entries(securityHeaders(path, ancestors))) {
    response.headers.set(name, value);
  }
  return response;
}
