import { SignInInput } from "@papertwig/core";
import { readSignupSource, signInCallbacks, withSignupSource } from "@papertwig/core/badge";
import { authorizeResumePath, withOAuthQuery } from "@papertwig/core/mcp";
import { log } from "@papertwig/platform/log";
import { authRequest, isSameOrigin, redirectWithCookies } from "@/lib/forward.ts";
import { verifiedOAuthQuery } from "@/lib/oauth-query.ts";
import { withAuth } from "@/lib/server.ts";

export const dynamic = "force-dynamic";

type Outcome = "sent" | "email" | "rate" | "send";

const STATUS: Record<Outcome, number> = { sent: 200, email: 400, rate: 429, send: 502 };

// The email form on /sign-in posts here. Goes through auth.handler, not auth.api, so
// Better Auth's rate limit and origin check apply (DECISIONS.md, 2026-12-02). A `from`
// field (the badge, Phase 5 slice 2) sends a new account to the welcome route and stays on
// every page this returns to. The page's script asks for JSON (`accept: application/json`)
// and shows the result in place; a plain form post (no JavaScript) is redirected back to
// /sign-in, with `?sent=1` or `?error=`. An AI app's signed request (`oauth_query`, Phase
// 8b) makes the link land on the authorize step again, which goes on to the consent screen.
export async function POST(request: Request): Promise<Response> {
  return withAuth(async (auth, baseURL) => {
    if (!isSameOrigin(request, baseURL)) return new Response("Forbidden", { status: 403 });
    const form = await request.formData().catch(() => null);
    const source = readSignupSource(form?.get("from"));
    const oauthQuery = await verifiedOAuthQuery(auth, form?.get("oauth_query"));
    const json = request.headers.get("accept")?.includes("application/json") === true;
    const back = (outcome: Outcome) =>
      json
        ? Response.json(outcome === "sent" ? { ok: true } : { ok: false, error: outcome }, {
            status: STATUS[outcome],
            headers: { "cache-control": "no-store" },
          })
        : redirectWithCookies(
            withOAuthQuery(
              withSignupSource(
                outcome === "sent" ? "/sign-in?sent=1" : `/sign-in?error=${outcome}`,
                source,
              ),
              oauthQuery,
            ),
          );
    const parsed = SignInInput.safeParse({ email: form?.get("email") });
    if (!parsed.success) return back("email");

    const res = await auth.handler(
      authRequest(request, baseURL, "/sign-in/magic-link", {
        email: parsed.data.email,
        ...(oauthQuery
          ? { callbackURL: authorizeResumePath(oauthQuery) }
          : signInCallbacks(source)),
        errorCallbackURL: withOAuthQuery(withSignupSource("/sign-in?via=link", source), oauthQuery),
      }),
    );
    if (res.status === 429) return back("rate");
    if (!res.ok) {
      log.warn("auth.magic_link_request", { status: res.status });
      return back("send");
    }
    return back("sent");
  });
}
