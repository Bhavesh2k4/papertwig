import { formUrl, projectFromHost } from "@papertwig/core/pages-url";
import { hashVerifyToken, VERIFY_TOKEN_PATTERN } from "@papertwig/core/waitlist";
import {
  LINK_TOKEN_PARAM,
  progressLines,
  referralUrl,
  shareText,
  statusShareLinks,
} from "@papertwig/core/waitlist-status";
import { type EntryLink, findEntryLink } from "@papertwig/db/public-waitlist-status";
import { Button } from "@papertwig/ui/components/button";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { pagesSite, withPagesDb } from "@/lib/server.ts";
import { VERIFY_STATUS, type VerifyStatus } from "@/lib/verify.ts";
import { SharePanel } from "./share-panel";

export const dynamic = "force-dynamic";

// The page a waitlist's confirmation email links to (Phase 4 slice 2), and from then on the
// person's status page (slice 5). Before confirming, opening it changes nothing: the button
// posts to /verify/confirm, so a mail scanner that follows the link confirms nobody. Once
// confirmed, the same link shows their place, their own link and their referrals, for good.
// The token is in the address (as `token`, which Cloudflare's logs blank), so the page is
// never indexed or stored, and sends only its origin as referrer: never the token, while the
// button's post keeps the Origin header the confirm route checks ("no-referrer" would make
// it null). Expired, replaced and unknown links read the same.
export const metadata: Metadata = {
  title: "Your waitlist spot",
  referrer: "strict-origin",
  robots: { index: false, follow: false },
};

type Search = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function VerifyPage({ searchParams }: Search) {
  const query = await searchParams;
  const status = statusOf(query.status);
  const raw = query[LINK_TOKEN_PARAM];
  const token = typeof raw === "string" ? raw : "";
  const found = await findLink(token);

  if (!found) {
    return (
      <Frame title="This link no longer works">
        <p className="text-lg text-muted-foreground">
          It may have expired or been replaced by a newer one. Join the waitlist again to get a new
          link.
        </p>
      </Frame>
    );
  }
  if (found.link.state === "status") {
    const address = formUrl(pagesSite(), found.project, found.link.formSlug);
    return <Status entry={found.link} address={address} justConfirmed={status === "confirmed"} />;
  }
  return (
    <Frame title="Confirm your email">
      <p className="text-lg text-muted-foreground">
        Press the button to keep your spot on {found.link.formName}.
      </p>
      <form method="post" action="/verify/confirm" className="grid gap-3">
        <input type="hidden" name={LINK_TOKEN_PARAM} value={token} />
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

type StatusEntry = Extract<EntryLink, { state: "status" }>;

function Status({
  entry,
  address,
  justConfirmed,
}: {
  entry: StatusEntry;
  /** The waitlist's own address on this host. */
  address: string;
  justConfirmed: boolean;
}) {
  const title = entry.position === null ? "You're on the list" : `You're #${entry.position}`;
  const url = referralUrl(address, entry.refCode);
  const text = shareText(entry.formName);
  return (
    <Frame title={title}>
      {justConfirmed ? (
        <p role="status" className="rounded-lg bg-muted px-4 py-3 text-sm font-medium">
          Thanks for confirming your email.
        </p>
      ) : null}
      <p className="text-lg text-muted-foreground">
        {entry.position === null
          ? `We're working out your place on the ${entry.formName} waitlist. Check back in a minute.`
          : `That's your place on the ${entry.formName} waitlist.`}
      </p>
      <section aria-labelledby="move-up" className="grid gap-4">
        <h2 id="move-up" className="text-lg font-medium">
          {entry.boost > 0 ? "Move up the list" : "Invite friends"}
        </h2>
        <ul className="grid gap-1 text-base">
          {progressLines(entry).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        {entry.published ? (
          <SharePanel url={url} text={text} links={statusShareLinks(url, text)} />
        ) : (
          <p className="text-muted-foreground">
            This waitlist isn't taking new signups right now, so there's no link to share.
          </p>
        )}
      </section>
      <p className="text-sm text-muted-foreground">
        Keep the email we sent you: its link brings you back to this page.
      </p>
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

/** What this host's link shows, and the host's project; null for anything else. */
async function findLink(token: string): Promise<{ link: EntryLink; project: string } | null> {
  if (!VERIFY_TOKEN_PATTERN.test(token)) return null;
  const host = (await headers()).get("host");
  const project = host ? projectFromHost(pagesSite(), host) : null;
  if (!project) return null;
  const tokenHash = await hashVerifyToken(token);
  const link = await withPagesDb((db) => findEntryLink(db, project, tokenHash, new Date()));
  return link ? { link, project } : null;
}
