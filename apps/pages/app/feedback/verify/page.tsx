import { VOTE_CONFIRM_PATH } from "@papertwig/core/vote";
import { VERIFY_TOKEN_PATTERN } from "@papertwig/core/waitlist";
import { LINK_TOKEN_PARAM } from "@papertwig/core/waitlist-status";
import { Button } from "@papertwig/ui/components/button";
import type { Metadata } from "next";
import { VOTER_CONFIRM_STATUS } from "@/lib/voter-confirm.ts";
import { AutoConfirm } from "../../verify/auto-confirm";

export const dynamic = "force-dynamic";

// The page a vote's confirmation email links to (Phase 7 slice 1b). As the waitlist's
// (app/verify/page.tsx), it posts its form by itself once it runs in a browser, so opening
// the link confirms; fetching it without running the page, as mail scanners do, changes
// nothing. No button (owner, 2026-12-24) unless there is no JavaScript or too many tries. It
// reads no database: whether the link still works is found when it posts. The token is in the address, so the
// page is never indexed and sends only its origin as referrer.
export const metadata: Metadata = {
  title: "Confirm your vote",
  referrer: "strict-origin",
  robots: { index: false, follow: false },
};

type Search = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function VoteVerifyPage({ searchParams }: Search) {
  const query = await searchParams;
  const status = VOTER_CONFIRM_STATUS.find((s) => s === query.status) ?? null;
  const raw = query[LINK_TOKEN_PARAM];
  const token = typeof raw === "string" ? raw : "";

  if (status === "failed" || status === "invalid" || !VERIFY_TOKEN_PATTERN.test(token)) {
    return (
      <Frame title="This link no longer works">
        <p className="text-lg text-muted-foreground">
          It may have expired or been replaced by a newer one. Vote again on the board to get a new
          link.
        </p>
        <BoardLink />
      </Frame>
    );
  }
  if (status === null) {
    return (
      <Frame title="Confirming your vote…">
        <form method="post" action={VOTE_CONFIRM_PATH} className="grid gap-3">
          <input type="hidden" name={LINK_TOKEN_PARAM} value={token} />
          <AutoConfirm />
          <noscript>
            <ConfirmButton />
          </noscript>
        </form>
      </Frame>
    );
  }
  return (
    <Frame title="Confirm your vote">
      <p className="text-lg text-muted-foreground">Press the button to count your vote.</p>
      <form method="post" action={VOTE_CONFIRM_PATH} className="grid gap-3">
        <input type="hidden" name={LINK_TOKEN_PARAM} value={token} />
        <p role="alert" className="text-sm font-medium text-destructive">
          Too many tries. Wait a minute, then try again.
        </p>
        <ConfirmButton />
      </form>
    </Frame>
  );
}

function ConfirmButton() {
  return (
    <Button type="submit" size="lg" className="justify-self-start">
      Confirm my vote
    </Button>
  );
}

function BoardLink() {
  return (
    <a href="/feedback" className="text-sm font-medium underline underline-offset-4">
      Back to the board
    </a>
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
