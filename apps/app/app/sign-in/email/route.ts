import { SignInInput } from "@papertwig/core";
import { log } from "@papertwig/platform/log";
import { authRequest, isSameOrigin, redirectWithCookies } from "@/lib/forward.ts";
import { withAuth } from "@/lib/server.ts";

export const dynamic = "force-dynamic";

// The email form on /sign-in posts here. Goes through auth.handler, not auth.api, so
// Better Auth's rate limit and origin check apply (DECISIONS.md, 2026-12-02).
export async function POST(request: Request): Promise<Response> {
  return withAuth(async (auth, baseURL) => {
    if (!isSameOrigin(request, baseURL)) return new Response("Forbidden", { status: 403 });
    const form = await request.formData().catch(() => null);
    const parsed = SignInInput.safeParse({ email: form?.get("email") });
    if (!parsed.success) return redirectWithCookies("/sign-in?error=email");

    const res = await auth.handler(
      authRequest(request, baseURL, "/sign-in/magic-link", {
        email: parsed.data.email,
        callbackURL: "/dashboard",
        errorCallbackURL: "/sign-in?via=link",
      }),
    );
    if (res.status === 429) return redirectWithCookies("/sign-in?error=rate");
    if (!res.ok) {
      log.warn("auth.magic_link_request", { status: res.status });
      return redirectWithCookies("/sign-in?error=send");
    }
    return redirectWithCookies("/sign-in/check-email");
  });
}
