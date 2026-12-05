import { signInErrorMessage } from "@papertwig/core";
import { Alert, AlertDescription } from "@papertwig/ui/components/alert";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { LogoMark } from "@papertwig/ui/marks";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/server.ts";
import { SubmitButton } from "./submit-button";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

// Both forms are plain HTML posts to route handlers, so sign-in works without JavaScript.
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

  return (
    <main className="mx-auto grid w-full max-w-sm gap-6 px-4 py-16">
      <div className="grid justify-items-center gap-3 text-center">
        <LogoMark size={40} />
        <h1 className="font-display text-title font-extrabold">Sign in to Papertwig</h1>
        <p className="text-sm text-muted-foreground">New here? Signing in creates your account.</p>
      </div>

      {message ? (
        <Alert variant="destructive">
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      ) : null}

      <form method="post" action="/sign-in/google">
        <SubmitButton variant="outline" pendingLabel="Opening Google…">
          Continue with Google
        </SubmitButton>
      </form>

      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        or
        <span className="h-px flex-1 bg-border" />
      </div>

      <form method="post" action="/sign-in/email" className="grid gap-3">
        <div className="grid gap-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            aria-invalid={error === "email" ? true : undefined}
          />
        </div>
        <SubmitButton pendingLabel="Sending…">Email me a sign-in link</SubmitButton>
      </form>
    </main>
  );
}
