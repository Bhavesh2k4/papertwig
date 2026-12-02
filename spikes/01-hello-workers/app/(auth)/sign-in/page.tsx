import { env } from "cloudflare:workers";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { SignInInput } from "@/lib/auth.ts";
import { withAuth } from "@/lib/session.ts";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  email: "Enter a valid email address.",
  rate: "Too many requests. Wait a minute and try again.",
  send: "We could not send the email. Try again.",
  link: "That link is invalid, used or expired. Ask for a new one.",
};

async function requestLink(formData: FormData): Promise<void> {
  "use server";
  const parsed = SignInInput.safeParse({ email: formData.get("email") });
  if (!parsed.success) redirect("/sign-in?error=email");
  // Through auth.handler, not auth.api, so Better Auth's rate limit and origin check apply.
  const h = await headers();
  const fwd = new Headers({ "content-type": "application/json", origin: env.BETTER_AUTH_URL });
  const ip = h.get("cf-connecting-ip");
  if (ip) fwd.set("cf-connecting-ip", ip);
  const body = JSON.stringify({ email: parsed.data.email, callbackURL: "/dashboard", errorCallbackURL: "/sign-in" });
  const res = await withAuth((auth) =>
    auth.handler(new Request(`${env.BETTER_AUTH_URL}/api/auth/sign-in/magic-link`, { method: "POST", headers: fwd, body })),
  );
  if (res.status === 429) redirect("/sign-in?error=rate");
  if (!res.ok) redirect("/sign-in?error=send");
  redirect("/sign-in?sent=1");
}

export default async function SignIn({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { sent, error } = await searchParams;
  // Better Auth replaces `error` with its own code (INVALID_TOKEN etc.) on a failed link.
  const message = error ? (ERRORS[error] ?? ERRORS.link) : undefined;

  return (
    <main className="mx-auto flex max-w-sm flex-col gap-4 p-6">
      <h1 className="text-2xl font-semibold">Sign in to Papertwig</h1>
      {sent ? (
        <p role="status">Check your inbox. The link works once and expires in 10 minutes.</p>
      ) : (
        <form action={requestLink} className="flex flex-col gap-2">
          <label htmlFor="email">Email</label>
          <input id="email" name="email" type="email" autoComplete="email" required maxLength={254} className="border px-2 py-1" />
          <button type="submit" className="border px-2 py-1">
            Email me a sign-in link
          </button>
        </form>
      )}
      {message && <p role="alert">{message}</p>}
    </main>
  );
}
