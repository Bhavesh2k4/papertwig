import { log } from "@papertwig/platform/log";
import { REQUEST_ID_HEADER, requestId } from "@papertwig/platform/request-id";
import { type NextRequest, NextResponse } from "next/server";
import { CHALLENGE_PATH, challengeParent } from "@/lib/challenge.ts";
import {
  ancestorsFor,
  embedAncestors,
  embedSlug,
  wallEmbedAncestors,
  wallEmbedSlug,
} from "@/lib/embed-policy.ts";
import { loadPublishedForm } from "@/lib/published-form.ts";
import { securityHeaders } from "@/lib/security-headers.ts";
import { pagesSite, withPagesDb } from "@/lib/server.ts";
import { loadWallAt } from "@/lib/wall-source.ts";

// Gives every request an ID (cf-ray on Cloudflare, else a UUID). It is passed on as a
// request header, so server code and onRequestError can log it, and returned to the
// client, so a person reporting a problem can quote it. A client's own value is replaced.
// Then the security headers, per path (lib/security-headers.ts); an embedded form's
// allowed sites are looked up here, since a page cannot set its own headers. Any site may
// frame the board's embeds (`/embed/feedback`, `roadmap`, `changelog`); a testimonial wall's embed
// (`/embed/testimonials/<wall>`, Phase 8 slice 7) takes its sites from the wall's copy.
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const id = requestId(request.headers);
  const headers = new Headers(request.headers);
  headers.set(REQUEST_ID_HEADER, id);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set(REQUEST_ID_HEADER, id);
  const path = request.nextUrl.pathname;
  const host = request.headers.get("host");
  const onError = (err: unknown) =>
    log.error("embed.policy", {
      requestId: id,
      error: err instanceof Error ? err.message : "unknown",
    });
  const formAncestors = (slug: string) =>
    embedAncestors(() => withPagesDb((db) => loadPublishedForm(db, host, slug)), onError);
  const slug = embedSlug(path);
  const wallSlug = wallEmbedSlug(path);
  const ancestors =
    path === CHALLENGE_PATH
      ? await challengeAncestors(request.nextUrl.searchParams, host, formAncestors, onError)
      : wallSlug !== null
        ? await wallEmbedAncestors(() => loadWallAt(host, wallSlug), onError)
        : slug === null
          ? undefined
          : await ancestorsFor(slug, formAncestors);
  for (const [name, value] of Object.entries(securityHeaders(path, ancestors))) {
    response.headers.set(name, value);
  }
  return response;
}

// Who may frame Turnstile's frame (lib/challenge.ts): the project's own listed custom domain,
// and when the form is embedded there (`embed=<form>`), the sites its embed allows too,
// since every frame above it must be allowed. Anything wrong: nobody.
async function challengeAncestors(
  params: URLSearchParams,
  host: string | null,
  formAncestors: (slug: string) => Promise<string>,
  onError: (err: unknown) => void,
): Promise<string> {
  try {
    const parent = await challengeParent(pagesSite(), host, params.get("parent"));
    if (!parent) return "'none'";
    const embed = params.get("embed");
    const sites = embed ? await formAncestors(embed) : "'none'";
    if (sites === "*") return "*";
    return sites === "'none'" ? `https://${parent}` : `https://${parent} ${sites}`;
  } catch (err) {
    onError(err);
    return "'none'";
  }
}
