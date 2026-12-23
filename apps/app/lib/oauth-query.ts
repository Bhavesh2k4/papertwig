import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import type { Auth } from "./auth.ts";

/**
 * An AI app's signed authorize query (Phase 8b) from a form or page, if Better Auth signed
 * it and it has not expired; else null, and the sign-in goes on as an ordinary one.
 */
export async function verifiedOAuthQuery(auth: Auth, raw: unknown): Promise<string | null> {
  if (typeof raw !== "string" || raw === "" || raw.length > 8192) return null;
  const { secret } = await auth.$context;
  return (await verifyOAuthQueryParams(raw, secret)) ? raw : null;
}
