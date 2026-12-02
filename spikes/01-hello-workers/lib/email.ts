import { env } from "cloudflare:workers";
import { Resend } from "resend";

// Phase 0 only: sent inside the request. Moves to the outbox in slice 4 (docs/DECISIONS.md).
// Never log the address, the URL or the token.
export async function sendMagicLinkEmail({ email, url }: { email: string; url: string }): Promise<void> {
  const { error } = await new Resend(env.RESEND_API_KEY).emails.send({
    from: "Papertwig <onboarding@resend.dev>",
    to: email,
    subject: "Your Papertwig sign-in link",
    text: `Sign in to Papertwig:\n\n${url}\n\nThis link works once and expires in 10 minutes. If you did not ask for it, ignore this email.`,
  });
  if (error) {
    console.error(JSON.stringify({ op: "email.magic_link", requestId: crypto.randomUUID(), name: error.name }));
    throw new Error("magic link email failed");
  }
}
