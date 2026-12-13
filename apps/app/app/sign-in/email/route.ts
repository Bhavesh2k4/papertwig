import { SignInInput } from "@papertwig/core";
import { readSignupSource, signInCallbacks, withSignupSource } from "@papertwig/core/badge";
import { log } from "@papertwig/platform/log";
import { authRequest, isSameOrigin, redirectWithCookies } from "@/lib/forward.ts";
import { withAuth } from "@/lib/server.ts";

export const dynamic = "force-dynamic";

// The email form on /sign-in posts here. Goes through auth.handler, not auth.api, so
// Better Auth's rate limit and origin check apply (DECISIONS.md, 2026-12-02). A `from`
// field (the badge, Phase 5 slice 2) sends a new account to the welcome route and stays on
// every page this returns to.
export async function POST(request: Request): Promise<Response> {
  return withAuth(async (auth, baseURL) => {
    if (!isSameOrigin(request, baseURL)) return new Response("Forbidden", { status: 403 });
    const form = await request.formData().catch(() => null);
    const source = readSignupSource(form?.get("from"));
    const back = (path: string) => redirectWithCookies(withSignupSource(path, source));
    const parsed = SignInInput.safeParse({ email: form?.get("email") });
    if (!parsed.success) return back("/sign-in?error=email");

    const res = await auth.handler(
      authRequest(request, baseURL, "/sign-in/magic-link", {
        email: parsed.data.email,
        ...signInCallbacks(source),
        errorCallbackURL: withSignupSource("/sign-in?via=link", source),
      }),
    );
    if (res.status === 429) return back("/sign-in?error=rate");
    if (!res.ok) {
      log.warn("auth.magic_link_request", { status: res.status });
      return back("/sign-in?error=send");
    }
    return back("/sign-in/check-email");
  });
}
