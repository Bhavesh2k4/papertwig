import {
  clientHost,
  isMcpScope,
  MCP_SCOPE_TEXT,
  oauthQueryFrom,
  withOAuthQuery,
} from "@papertwig/core/mcp";
import { connectionWorkspaceIds, workspaceChoices } from "@papertwig/db/mcp";
import { Button, buttonVariants } from "@papertwig/ui/components/button";
import { CheckIcon } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { verifiedOAuthQuery } from "@/lib/oauth-query.ts";
import { withSessionDb } from "@/lib/server.ts";
import { AuthShell } from "../sign-in/auth-shell";
import { StatusPanel } from "../status-panel";
import { consentAction } from "./actions";

export const metadata: Metadata = { title: "Connect an AI app", robots: { index: false } };
export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  none: "Tick at least one workspace.",
  not_allowed: "One of those workspaces can’t be connected. Tick only ones on Starter or Pro.",
  failed: "Something went wrong. Try again, or start again from your AI app.",
};

// The consent screen for AI apps (Phase 8b slice 1; DECISIONS 2026-12-23). Better Auth sends
// a signed-in person here with the app's signed request. The app's host is shown large,
// against phishing; then what it may do, and the workspaces it may reach, as ticks.
// Workspaces whose owner is on Free show, unticked and off. The ticks can change any time
// in Account.
export default async function ConnectPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const raw = oauthQueryFrom(params);
  const h = await headers();
  const view = await withSessionDb(async ({ db, auth, session }) => {
    const oauthQuery = await verifiedOAuthQuery(auth, raw);
    if (!oauthQuery) return null;
    if (!session) return { kind: "signIn" as const, to: withOAuthQuery("/sign-in", oauthQuery) };
    const query = new URLSearchParams(oauthQuery);
    const clientId = query.get("client_id") ?? "";
    const client = await auth.api
      .getOAuthClientPublic({ query: { client_id: clientId }, headers: h })
      .catch(() => null);
    if (!client) return null;
    const ticked = new Set(await connectionWorkspaceIds(db, session.user.id, clientId));
    return {
      kind: "consent" as const,
      oauthQuery,
      host: clientHost(clientId) ?? clientId,
      name: client.client_name ?? null,
      email: session.user.email,
      scopes: (query.get("scope") ?? "").split(" ").filter(isMcpScope),
      choices: (await workspaceChoices(db, session.user.id)).map((c) => ({
        ...c,
        checked: c.allowed && ticked.has(c.id),
      })),
    };
  });
  if (view?.kind === "signIn") redirect(view.to);

  if (!view) {
    return (
      <AuthShell>
        <StatusPanel
          title="This request has expired"
          actions={
            <Link href="/dashboard" className={buttonVariants()}>
              Go to Papertwig
            </Link>
          }
        >
          <p>Start connecting again from your AI app.</p>
        </StatusPanel>
      </AuthShell>
    );
  }

  const { oauthQuery, host, name, email, scopes, choices } = view;
  const anyAllowed = choices.some((c) => c.allowed);
  const onlyOne = choices.filter((c) => c.allowed).length === 1;
  const error = typeof params.error === "string" ? (ERRORS[params.error] ?? null) : null;

  return (
    <AuthShell>
      <form
        action={consentAction}
        className="grid w-full max-w-[460px] animate-card-in gap-5 rounded-[28px] border border-border bg-card p-6 shadow-auth-card sm:p-8"
      >
        <input type="hidden" name="oauth_query" value={oauthQuery} />
        <div className="grid gap-2">
          <p className="text-sm text-muted-foreground">An AI app wants to connect to Papertwig</p>
          <h1 className="font-display text-title font-extrabold break-words">{host}</h1>
          {name && name !== host ? (
            <p className="text-sm text-muted-foreground">It calls itself “{name}”.</p>
          ) : null}
          <p className="text-sm text-muted-foreground">
            Only allow this if you started connecting from {host}. You’re signed in as {email}.
          </p>
        </div>

        <section aria-labelledby="connect-scopes" className="grid gap-2">
          <h2 id="connect-scopes" className="text-sm font-semibold">
            It will be able to
          </h2>
          <ul className="grid gap-1.5 text-sm">
            {scopes.map((scope) => (
              <li key={scope} className="flex items-start gap-2">
                <CheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
                {MCP_SCOPE_TEXT[scope]}
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            It can never delete anything, send emails, or change billing, members or domains.
          </p>
        </section>

        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm font-semibold">In these workspaces</legend>
          {choices.map((c) => (
            <label
              key={c.id}
              className={
                c.allowed
                  ? "flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
                  : "flex items-start gap-3 rounded-xl border border-border p-3 text-muted-foreground"
              }
            >
              <input
                type="checkbox"
                name="workspace"
                value={c.id}
                defaultChecked={c.checked || (onlyOne && c.allowed)}
                disabled={!c.allowed}
                className="mt-0.5 size-4 accent-primary"
              />
              <span className="grid gap-0.5 text-sm">
                <span className="font-medium">{c.name}</span>
                {c.allowed ? null : <span className="text-xs">Needs the Starter or Pro plan.</span>}
              </span>
            </label>
          ))}
          {anyAllowed ? (
            <p className="text-xs text-muted-foreground">
              You can change these any time in Account, Connected AI apps.
            </p>
          ) : (
            <p className="text-sm">
              Connecting an AI app is on the Starter and Pro plans.{" "}
              <Link href="/dashboard/settings/plan" className="font-medium underline">
                See plans
              </Link>
            </p>
          )}
        </fieldset>

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2">
          <Button type="submit" name="decision" value="deny" variant="outline" size="lg">
            Deny
          </Button>
          {anyAllowed ? (
            <Button type="submit" name="decision" value="allow" size="lg">
              Allow
            </Button>
          ) : null}
        </div>
      </form>
    </AuthShell>
  );
}
