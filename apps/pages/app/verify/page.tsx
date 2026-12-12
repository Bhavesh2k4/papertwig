import { projectFromHost } from "@papertwig/core/pages-url";
import { hashVerifyToken, VERIFY_TOKEN_PATTERN } from "@papertwig/core/waitlist";
import { findVerifyLink } from "@papertwig/db/public-waitlist";
import { Button } from "@papertwig/ui/components/button";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { pagesSite, withPagesDb } from "@/lib/server.ts";
import { VERIFY_STATUS, type VerifyStatus } from "@/lib/verify.ts";

export const dynamic = "force-dynamic";

// The page a waitlist's confirmation email links to (Phase 4 slice 2). Opening it changes
// nothing: the button posts to /verify/confirm, so a mail scanner that follows the link
// confirms nobody. The token is in the address, so the page is never indexed and sends
// only its origin as referrer: never the token, while the button's post keeps the Origin
// header the confirm route checks ("no-referrer" would make it null). Expired, used and
// unknown links read the same.
export const metadata: Metadata = {
  title: "Confirm your email",
  referrer: "strict-origin",
  robots: { index: false, follow: false },
};

type Search = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function VerifyPage({ searchParams }: Search) {
  const query = await searchParams;
  const status = statusOf(query.status);
  if (status === "confirmed") {
    return (
      <Frame title="You're confirmed">
        <p role="status" className="text-lg text-muted-foreground">
          Thanks for confirming your email. Your spot on the waitlist is saved.
        </p>
      </Frame>
    );
  }

  const token = typeof query.t === "string" ? query.t : "";
  const link = await liveLink(token);
  if (!link) {
    return (
      <Frame title="This link no longer works">
        <p className="text-lg text-muted-foreground">
          It may have expired or been used already. Join the waitlist again to get a new link.
        </p>
      </Frame>
    );
  }
  return (
    <Frame title="Confirm your email">
      <p className="text-lg text-muted-foreground">
        Press the button to keep your spot on {link.formName}.
      </p>
      <form method="post" action="/verify/confirm" className="grid gap-3">
        <input type="hidden" name="t" value={token} />
        {status === "busy" ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            Too many tries. Wait a minute, then try again.
          </p>
        ) : null}
        <Button type="submit" size="lg" className="justify-self-start">
          Confirm my email
        </Button>
      </form>
    </Frame>
  );
}

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-card px-6 py-12">
      <div className="grid w-full max-w-[560px] gap-6">
        <h1 className="text-[1.75rem] leading-tight font-medium tracking-[-0.015em]">{title}</h1>
        {children}
      </div>
    </main>
  );
}

function statusOf(value: unknown): VerifyStatus | null {
  return VERIFY_STATUS.find((s) => s === value) ?? null;
}

/** The form this host's live link belongs to; null for anything else. */
async function liveLink(token: string): Promise<{ formName: string } | null> {
  if (!VERIFY_TOKEN_PATTERN.test(token)) return null;
  const host = (await headers()).get("host");
  const project = host ? projectFromHost(pagesSite(), host) : null;
  if (!project) return null;
  const tokenHash = await hashVerifyToken(token);
  return withPagesDb((db) => findVerifyLink(db, project, tokenHash, new Date()));
}
