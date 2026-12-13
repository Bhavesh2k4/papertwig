import { signInErrorMessage } from "@papertwig/core";
import { readSignupSource } from "@papertwig/core/badge";
import { Alert, AlertDescription } from "@papertwig/ui/components/alert";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/server.ts";
import { AuthShell, AuthTitle, GoogleG } from "./auth-shell";
import { SubmitButton } from "./submit-button";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

// Both forms are plain HTML posts to route handlers, so sign-in works without JavaScript.
// Email first, Google second (docs/design/ui-refresh/signin.html). `?from=badge` (Phase 5
// slice 2) rides along in both forms, so a new account records where it came from.
export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (await getSession()) redirect("/dashboard");
  const params = await searchParams;
  const error = typeof params.error === "string" ? params.error : undefined;
  const via = typeof params.via === "string" ? params.via : undefined;
  const message = signInErrorMessage(error, via);
  const source = readSignupSource(params.from);
  const from = source ? <input type="hidden" name="from" value={source} /> : null;

  return (
    <AuthShell>
      <AuthTitle>Sign in</AuthTitle>
      <p className="mt-3 mb-8 text-[0.9375rem] leading-normal text-muted-foreground">
        New here? Signing in creates your account.
      </p>

      {message ? (
        <Alert variant="destructive" className="mb-6">
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      ) : null}

      <form method="post" action="/sign-in/email" className="grid">
        {from}
        <Label htmlFor="email" className="mb-2 text-[0.8125rem] font-semibold">
          Work email
        </Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          placeholder="you@company.com"
          aria-invalid={error === "email" ? true : undefined}
          className="h-[46px] rounded-[10px] px-3.5 text-[0.9375rem] pointer-coarse:h-12"
        />
        <div className="mt-3">
          <SubmitButton pendingLabel="Sending…" rememberEmail>
            Email me a sign-in link
          </SubmitButton>
        </div>
      </form>

      <div className="my-7 flex items-center gap-3.5 text-[0.8125rem] text-subtle-foreground">
        <span className="h-px flex-1 bg-border" />
        or
        <span className="h-px flex-1 bg-border" />
      </div>

      <form method="post" action="/sign-in/google">
        {from}
        <SubmitButton variant="outline" pendingLabel="Opening Google…">
          <GoogleG />
          Continue with Google
        </SubmitButton>
      </form>
    </AuthShell>
  );
}
