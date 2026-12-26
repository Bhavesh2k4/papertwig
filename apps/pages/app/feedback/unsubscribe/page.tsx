import { readUnsubscribe, UNSUBSCRIBE_CONFIRM_PATH } from "@papertwig/core/changelog-notice";
import type { Metadata } from "next";
import { voterKey } from "@/lib/server.ts";
import { UnsubscribePage } from "../../unsubscribe-page";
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

export default async function BoardUnsubscribePage({ searchParams }: Search) {
  const query = await searchParams;
  const v = typeof query.v === "string" ? query.v : "";
  const t = typeof query.t === "string" ? query.t : "";
  const board = await loadRequestBoard();
  const name = board?.snapshot.projectName ?? "this project";
  const signed = await readUnsubscribe(await voterKey(), v, t);
  const invalid = query.status === "invalid" || !signed;
  return (
    <UnsubscribePage
      state={query.status === "done" ? "done" : invalid ? "invalid" : "ask"}
      project={name}
      ask="No more weekly email, and no email when an idea you follow ships. If you vote or comment again, its confirmation email still comes."
      done={`You won't get ${name}'s updates: no weekly email, and no email when an idea you follow ships.`}
      action={`${UNSUBSCRIBE_CONFIRM_PATH}?${new URLSearchParams({ v, t })}`}
      back={
        <a href="/feedback" className="text-sm font-medium underline underline-offset-4">
          Back to the board
        </a>
      }
    />
  );
}
