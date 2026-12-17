import { signInErrorMessage } from "@papertwig/core";
import { ACCEPT_ERRORS } from "@papertwig/core/invite";
import { hashVerifyToken, VERIFY_TOKEN_PATTERN } from "@papertwig/core/waitlist";
import { findInvite } from "@papertwig/db/invite-accept";
import { Button, buttonVariants } from "@papertwig/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { withSessionDb } from "@/lib/server.ts";
import { AuthShell } from "../../sign-in/auth-shell";
import { StatusPanel } from "../../status-panel";
import { acceptInviteAction } from "./actions";

export const metadata: Metadata = { title: "Invite", robots: { index: false } };
export const dynamic = "force-dynamic";

const JOIN_ERRORS: Record<string, string> = {
  gone: ACCEPT_ERRORS.gone,
  wrong_email: ACCEPT_ERRORS.wrongEmail,
  no_room: ACCEPT_ERRORS.noRoom,
};

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

// The link in an invite email (Phase 6b slice 3b). Signed out: one button emails a sign-in
// link to the invited address, which brings them back here. Signed in as that address: one
// button joins. Signed in as anyone else: nothing happens; they can log out and come back.
export default async function InvitePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token } = await params;
  const query = await searchParams;
  const error = first(query.error);
  const found = VERIFY_TOKEN_PATTERN.test(token)
    ? await withSessionDb(async ({ db, session }) => ({
        invite: await findInvite(db, await hashVerifyToken(token), new Date()),
        signedInAs: session?.user.email.toLowerCase() ?? null,
      }))
    : null;
  const invite = found?.invite;

  if (!found || !invite?.live) {
    return (
      <AuthShell>
        <StatusPanel
          title="This invite has ended"
          actions={
            <Link href="/dashboard" className={buttonVariants()}>
              Go to Papertwig
            </Link>
          }
        >
          <p>{ACCEPT_ERRORS.gone}</p>
        </StatusPanel>
      </AuthShell>
    );
  }

  const intro = `${invite.inviterName} invited ${invite.email} to the ${invite.workspaceName} workspace on Papertwig.`;
  const joinError = error && Object.hasOwn(JOIN_ERRORS, error) ? JOIN_ERRORS[error] : null;

  if (found.signedInAs === null) {
    const sent = first(query.sent) === "1" && !error;
    const signInError = joinError ? null : signInErrorMessage(error);
    return (
      <AuthShell>
        <StatusPanel
          title={`Join ${invite.workspaceName}`}
          actions={
            sent ? null : (
              <form method="post" action={`/invite/${token}/sign-in`}>
                <Button type="submit" size="lg">
                  Email me a sign-in link
                </Button>
              </form>
            )
          }
        >
          <p>{intro}</p>
          {sent ? (
            <p role="status" className="font-medium text-foreground">
              Check your inbox: we sent a sign-in link to {invite.email}. It brings you back here to
              join.
            </p>
          ) : (
            <p>Sign in with that address to join. We’ll email you a link; no password.</p>
          )}
          {signInError && (
            <p role="alert" className="text-destructive">
              {signInError}
            </p>
          )}
        </StatusPanel>
      </AuthShell>
    );
  }

  if (found.signedInAs !== invite.email) {
    return (
      <AuthShell>
        <StatusPanel
          title="This invite is for someone else"
          actions={
            <form method="post" action="/sign-out">
              <input type="hidden" name="invite" value={token} />
              <Button type="submit" size="lg">
                Log out
              </Button>
            </form>
          }
        >
          <p>{intro}</p>
          <p>
            You’re signed in as {found.signedInAs}. Log out, then sign in with {invite.email} to
            join.
          </p>
        </StatusPanel>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <StatusPanel
        title={`Join ${invite.workspaceName}`}
        actions={
          <form action={acceptInviteAction.bind(null, token)}>
            <Button type="submit" size="lg">
              Join {invite.workspaceName}
            </Button>
          </form>
        }
      >
        <p>{intro}</p>
        <p>As a member you can make and edit projects and forms, publish, and read responses.</p>
        {joinError && (
          <p role="alert" className="text-destructive">
            {joinError}
          </p>
        )}
      </StatusPanel>
    </AuthShell>
  );
}
