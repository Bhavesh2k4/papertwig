import { readUnsubscribe, UNSUBSCRIBE_CONFIRM_PATH } from "@papertwig/core/changelog-notice";
import { Button } from "@papertwig/ui/components/button";
import type { Metadata } from "next";
import { voterKey } from "@/lib/server.ts";
import { loadRequestBoard } from "../board-data";

export const dynamic = "force-dynamic";

// The page a changelog email's unsubscribe link opens (Phase 7 slice 7). Opening it changes
// nothing (mail scanners fetch links): it checks the token, and its button posts to
// UNSUBSCRIBE_CONFIRM_PATH with the same voter and token, which checks them again. The token is in the address, so the page is never
// indexed and sends only its origin as referrer. The project's name comes from the board's
// KV copy; no database read.
export const metadata: Metadata = {
  title: "Unsubscribe",
  referrer: "strict-origin",
  robots: { index: false, follow: false },
};

type Search = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function UnsubscribePage({ searchParams }: Search) {
  const query = await searchParams;
  const v = typeof query.v === "string" ? query.v : "";
  const t = typeof query.t === "string" ? query.t : "";
  const board = await loadRequestBoard();
  const name = board?.snapshot.projectName ?? "this project";

  if (query.status === "done") {
    return (
      <Frame title="You're unsubscribed">
        <p className="text-lg text-muted-foreground">
          You won't get {name}'s updates: no weekly email, and no email when an idea you follow
          ships.
        </p>
        <BoardLink />
      </Frame>
    );
  }
  const signed = await readUnsubscribe(await voterKey(), v, t);
  if (query.status === "invalid" || !signed) {
    return (
      <Frame title="This link isn't valid">
        <p className="text-lg text-muted-foreground">
          Use the unsubscribe link from the latest email you got from {name}.
        </p>
        <BoardLink />
      </Frame>
    );
  }
  const action = `${UNSUBSCRIBE_CONFIRM_PATH}?${new URLSearchParams({ v, t })}`;
  return (
    <Frame title={`Stop emails from ${name}?`}>
      <p className="text-lg text-muted-foreground">
        No more weekly email, and no email when an idea you follow ships. If you vote or comment
        again, its confirmation email still comes.
      </p>
      <form method="post" action={action}>
        <input type="hidden" name="List-Unsubscribe" value="One-Click" />
        <Button type="submit" size="lg">
          Unsubscribe
        </Button>
      </form>
    </Frame>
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
        <h1 className="text-[1.75rem] leading-tight font-medium tracking-[-0.015em] break-words">
          {title}
        </h1>
        {children}
      </div>
    </main>
  );
}
