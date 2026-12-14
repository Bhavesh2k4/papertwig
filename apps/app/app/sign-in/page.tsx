import { SIGN_IN_ERRORS, signInErrorMessage } from "@papertwig/core";
import { readSignupSource } from "@papertwig/core/badge";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MAGIC_LINK_MINUTES } from "@/lib/auth.ts";
import { getSession } from "@/lib/server.ts";
import { AuthShell } from "./auth-shell";
import { type SendError, SignInCard } from "./sign-in-card";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

const SEND_ERRORS: Record<SendError, string> = {
  email: SIGN_IN_ERRORS.email,
  rate: SIGN_IN_ERRORS.rate,
  send: SIGN_IN_ERRORS.send,
};

const isSendError = (code: string | undefined): code is SendError =>
  code !== undefined && Object.hasOwn(SEND_ERRORS, code);

// Email first, Google second, one card (owner's sign-in design, Phase 5b). Sending a link
// keeps you here: the card turns into "Check your inbox". Both forms still work as plain
// HTML posts without JavaScript (the email route then redirects back with ?sent=1 or
// ?error=). `?from=badge` (Phase 5 slice 2) rides along, so a new account records where it
// came from. Errors from sending show under the field; a failed link or Google sign-in
// shows above the form.
export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (await getSession()) redirect("/dashboard");
  const params = await searchParams;
  const error = typeof params.error === "string" ? params.error : undefined;
  const via = typeof params.via === "string" ? params.via : undefined;
  const fieldError = isSendError(error) && via === undefined ? SEND_ERRORS[error] : null;
  const alert = fieldError ? null : (signInErrorMessage(error, via) ?? null);

  return (
    <AuthShell>
      <SignInCard
        source={readSignupSource(params.from)}
        initialSent={params.sent === "1" && !error}
        initialError={fieldError}
        alert={alert}
        messages={SEND_ERRORS}
        minutes={MAGIC_LINK_MINUTES}
      />
    </AuthShell>
  );
}
