import { readSignupSource } from "@papertwig/core/badge";
import { recordSignupSource } from "@papertwig/db/signup-source";
import { log } from "@papertwig/platform/log";
import { redirectWithCookies } from "@/lib/forward.ts";
import { withWorkspace } from "@/lib/server.ts";

export const dynamic = "force-dynamic";

// GET /sign-in/welcome?from=badge (Phase 5 slice 2): where Better Auth sends an account it
// has just created when the sign-in carried a source (core badge.ts). Records the source on
// the signed-in user's own row, once and only while the account is under an hour old, then
// always goes to the dashboard. A signed-out visitor goes to /sign-in (withWorkspace).
// Anyone can link a new user here; the worst it does is tag their own new account, which
// changes only our own signup counts (DECISIONS 2026-12-13).
export async function GET(request: Request): Promise<Response> {
  const source = readSignupSource(new URL(request.url).searchParams.get("from"));
  return withWorkspace(async ({ db, userId }) => {
    if (source) {
      try {
        if (await recordSignupSource(db, userId, source))
          log.info("auth.signup_source", { source });
      } catch (err) {
        // Counting is not worth a failed sign-in.
        log.warn("auth.signup_source", { error: err instanceof Error ? err.name : "unknown" });
      }
    }
    return redirectWithCookies("/dashboard");
  });
}
