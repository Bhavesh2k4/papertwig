import { log } from "@papertwig/platform/log";
import { z } from "zod";
import { authRequest, isSameOrigin, redirectWithCookies } from "@/lib/forward.ts";
import { withAuth } from "@/lib/server.ts";

export const dynamic = "force-dynamic";

const SocialResponse = z.object({ url: z.url({ protocol: /^https$/ }) });

// The "Continue with Google" button posts here. Better Auth answers with Google's URL and
// sets the OAuth state cookie; both are passed to the browser in one redirect.
export async function POST(request: Request): Promise<Response> {
  return withAuth(async (auth, baseURL) => {
    if (!isSameOrigin(request, baseURL)) return new Response("Forbidden", { status: 403 });
    const res = await auth.handler(
      authRequest(request, baseURL, "/sign-in/social", {
        provider: "google",
        callbackURL: "/dashboard",
        errorCallbackURL: "/sign-in?via=google",
      }),
    );
    if (res.status === 429) return redirectWithCookies("/sign-in?error=rate");
    const parsed = SocialResponse.safeParse(res.ok ? await res.json().catch(() => null) : null);
    if (!parsed.success || new URL(parsed.data.url).hostname !== "accounts.google.com") {
      log.warn("auth.google_start", { status: res.status });
      return redirectWithCookies("/sign-in?error=google");
    }
    return redirectWithCookies(parsed.data.url, res);
  });
}
