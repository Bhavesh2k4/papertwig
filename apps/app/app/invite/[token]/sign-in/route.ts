import { hashVerifyToken, VERIFY_TOKEN_PATTERN } from "@papertwig/core/waitlist";
import { findInvite } from "@papertwig/db/invite-accept";
import { log } from "@papertwig/platform/log";
import { authRequest, isSameOrigin, redirectWithCookies } from "@/lib/forward.ts";
import { withSessionDb } from "@/lib/server.ts";

export const dynamic = "force-dynamic";

// The invite page's "Email me a sign-in link" button (Phase 6b slice 3b). The address is
// the invite's own, never one from the form, so the link can only sign in the person
// invited. Goes through auth.handler like /sign-in/email, so its rate limit applies, and
// the link brings them back to the invite page to join.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
): Promise<Response> {
  const { token } = await params;
  if (!VERIFY_TOKEN_PATTERN.test(token)) return new Response("Not found", { status: 404 });
  const back = `/invite/${token}`;
  return withSessionDb(async ({ db, auth, baseURL }) => {
    if (!isSameOrigin(request, baseURL)) return new Response("Forbidden", { status: 403 });
    const invite = await findInvite(db, await hashVerifyToken(token), new Date());
    if (!invite?.live) return redirectWithCookies(back);
    const res = await auth.handler(
      authRequest(request, baseURL, "/sign-in/magic-link", {
        email: invite.email,
        callbackURL: back,
        newUserCallbackURL: back,
        errorCallbackURL: `${back}?error=link`,
      }),
    );
    if (res.status === 429) return redirectWithCookies(`${back}?error=rate`);
    if (!res.ok) {
      log.warn("auth.magic_link_request", { status: res.status });
      return redirectWithCookies(`${back}?error=send`);
    }
    return redirectWithCookies(`${back}?sent=1`);
  });
}
