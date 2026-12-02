import { withAuth } from "@/lib/session.ts";

export const dynamic = "force-dynamic";

function handle(request: Request): Promise<Response> {
  return withAuth((auth) => auth.handler(request));
}

export { handle as GET, handle as POST };
