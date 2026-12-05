import { withAuth } from "@/lib/server.ts";

// Better Auth's own routes: the magic-link verify link, the Google callback, session
// reads. Our forms post to /sign-in/* and /sign-out instead (see those routes).
export const dynamic = "force-dynamic";

function handle(request: Request): Promise<Response> {
  return withAuth((auth) => auth.handler(request));
}

export { handle as GET, handle as POST };
