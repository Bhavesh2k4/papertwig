"use server";

import { withOAuthQuery } from "@papertwig/core/mcp";
import { setConnectionWorkspaces } from "@papertwig/db/mcp";
import { log } from "@papertwig/platform/log";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { verifiedOAuthQuery } from "@/lib/oauth-query.ts";
import { withSessionDb } from "@/lib/server.ts";

const Consent = z.object({
  decision: z.enum(["allow", "deny"]),
  workspaces: z.array(z.string().min(1).max(100)).max(50),
});

const Redirect = z.object({ url: z.url({ protocol: /^https?$/ }) });

// The consent screen's answer (Phase 8b slice 1; DECISIONS 2026-12-23). Allow saves the
// ticked workspaces (each one the person's, on a plan with MCP), then tells Better Auth,
// which sends the browser back to the AI app with a code. Deny sends it back with
// access_denied. The app and the request come from the signed query, never from the form.
export async function consentAction(formData: FormData): Promise<void> {
  const h = await headers();
  const outcome = await withSessionDb(async ({ db, auth, session }) => {
    const oauthQuery = await verifiedOAuthQuery(auth, formData.get("oauth_query"));
    if (!oauthQuery) return { to: "/connect" };
    if (!session) return { to: withOAuthQuery("/sign-in", oauthQuery) };
    const parsed = Consent.safeParse({
      decision: formData.get("decision"),
      workspaces: formData.getAll("workspace"),
    });
    const back = (error: string) => ({
      to: withOAuthQuery(`/connect?error=${error}`, oauthQuery),
    });
    if (!parsed.success) return back("none");
    const clientId = new URLSearchParams(oauthQuery).get("client_id") ?? "";
    const accept = parsed.data.decision === "allow";
    if (accept) {
      const saved = await setConnectionWorkspaces(
        db,
        session.user.id,
        clientId,
        parsed.data.workspaces,
      );
      if (!saved.ok) return back(saved.error);
    }
    const answer = await auth.api
      .oauth2Consent({ body: { accept, oauth_query: oauthQuery }, headers: h })
      .catch((err: unknown) => {
        log.warn("mcp.consent_failed", { error: err instanceof Error ? err.name : "unknown" });
        return null;
      });
    const next = Redirect.safeParse(answer);
    if (!next.success) return back("failed");
    log.info(accept ? "mcp.connected" : "mcp.denied", {
      workspaces: parsed.data.workspaces.length,
    });
    return { to: next.data.url };
  });
  redirect(outcome.to);
}
