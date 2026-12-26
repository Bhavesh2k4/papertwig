import { INVITE_STOP_CONFIRM_PATH, readInviteLink } from "@papertwig/core/testimonial-invite";
import { invitedCustomer } from "@papertwig/db/public-invite";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { projectOfHost } from "@/lib/host.ts";
import { pagesSite, voterKey, withPagesDb } from "@/lib/server.ts";
import { UnsubscribePage } from "../../unsubscribe-page";

export const dynamic = "force-dynamic";

// The page an invite's unsubscribe link opens (Phase 10; core testimonial-invite.ts). The
// token is in the address, so the page is never indexed and sends only its origin as referrer.
export const metadata: Metadata = {
  title: "Unsubscribe",
  referrer: "strict-origin",
  robots: { index: false, follow: false },
};

type Search = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function InviteUnsubscribePage({ searchParams }: Search) {
  const query = await searchParams;
  const i = typeof query.i === "string" ? query.i : "";
  const t = typeof query.t === "string" ? query.t : "";
  const host = (await headers()).get("host");
  const slug = host ? await projectOfHost(pagesSite(), host) : null;
  const id = slug ? await readInviteLink(await voterKey(), "stop", i, t) : null;
  const invited = slug && id ? await withPagesDb((db) => invitedCustomer(db, slug, id)) : null;
  const name = invited?.projectName ?? "this project";
  const invalid = query.status === "invalid" || !invited;
  return (
    <UnsubscribePage
      state={invalid ? "invalid" : query.status === "done" ? "done" : "ask"}
      project={name}
      ask={`${name} won't ask you for a testimonial again.`}
      done={`${name} won't ask you for a testimonial again.`}
      action={`${INVITE_STOP_CONFIRM_PATH}?${new URLSearchParams({ i, t })}`}
    />
  );
}
