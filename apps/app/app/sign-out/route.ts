import { authRequest, isSameOrigin, redirectWithCookies } from "@/lib/forward.ts";
import { withAuth } from "@/lib/server.ts";

export const dynamic = "force-dynamic";

// The sign-out button posts here. Better Auth deletes the session row and clears the
// cookie; a POST from another site is refused, so a link cannot sign anyone out.
export async function POST(request: Request): Promise<Response> {
  return withAuth(async (auth, baseURL) => {
    if (!isSameOrigin(request, baseURL)) return new Response("Forbidden", { status: 403 });
    const res = await auth.handler(authRequest(request, baseURL, "/sign-out", {}));
    return redirectWithCookies("/sign-in", res);
  });
}
