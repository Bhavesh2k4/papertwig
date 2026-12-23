import { oauthProviderAuthServerMetadata } from "@better-auth/oauth-provider";
import { withAuth } from "@/lib/server.ts";

// Where AI apps find how to sign in (RFC 8414; Phase 8b). The issuer is
// `${BETTER_AUTH_URL}/api/auth`, so its metadata sits at this path, with the issuer's path
// after the well-known part. Better Auth writes the document.
export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  return withAuth((auth) => oauthProviderAuthServerMetadata(auth)(request));
}
