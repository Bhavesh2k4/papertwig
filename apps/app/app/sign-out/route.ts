import { VERIFY_TOKEN_PATTERN } from "@papertwig/core/waitlist";
import { authRequest, isSameOrigin, redirectWithCookies } from "@/lib/forward.ts";
import { withAuth } from "@/lib/server.ts";

export const dynamic = "force-dynamic";

// The sign-out button posts here. Better Auth deletes the session row and clears the
// cookie; a POST from another site is refused, so a link cannot sign anyone out. The invite
// page (Phase 6b slice 3b) sends its token, to come back there and sign in as the invited
// address; only a token's shape is accepted, so this cannot redirect anywhere else.
export async function POST(request: Request): Promise<Response> {
  return withAuth(async (auth, baseURL) => {
    if (!isSameOrigin(request, baseURL)) return new Response("Forbidden", { status: 403 });
    const form = await request.formData().catch(() => null);
    const invite = form?.get("invite");
    const next =
      typeof invite === "string" && VERIFY_TOKEN_PATTERN.test(invite)
        ? `/invite/${invite}`
        : "/sign-in";
    const res = await auth.handler(authRequest(request, baseURL, "/sign-out", {}));
    return redirectWithCookies(next, res);
  });
}
