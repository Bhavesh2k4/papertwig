import { hashVerifyToken, VERIFY_TOKEN_PATTERN } from "@papertwig/core/waitlist";
import {
  LINK_TOKEN_PARAM,
  progressLines,
  referralUrl,
  shareText,
  statusShareLinks,
} from "@papertwig/core/waitlist-status";
import { type EntryLink, findEntryLink } from "@papertwig/db/public-waitlist-status";
import { Button, buttonVariants } from "@papertwig/ui/components/button";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { projectOfHost } from "@/lib/host.ts";
import { pagesSite, withPagesDb } from "@/lib/server.ts";
import { LEAVE_PARAM, VERIFY_STATUS, type VerifyStatus } from "@/lib/verify.ts";
import { AutoConfirm } from "./auto-confirm";
import { SharePanel } from "./share-panel";

export const dynamic = "force-dynamic";

// The page a waitlist's confirmation email links to (Phase 4 slice 2), and from then on the
// person's status page (slice 5). Before confirming, the page posts its form to
// /verify/confirm by itself once it runs in a browser (owner, 2026-12-13), so opening the
// link confirms; fetching it without running the page, as mail scanners do, changes
// nothing. It tries once, and shows no button (owner, 2026-12-24) unless that try failed or
// was refused, or there is no JavaScript. Once confirmed, the same link shows their place, their own link and their referrals, for good.
// The token is in the address (as `token`, which Cloudflare's logs blank), so the page is
// never indexed or stored, and sends only its origin as referrer: never the token, while the
// button's post keeps the Origin header the confirm route checks ("no-referrer" would make
// it null). Expired, replaced and unknown links read the same. With `leave=1` (slice 7) it
// asks before the person leaves; that button posts to /verify/leave, so again opening a
// link removes nobody.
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
  if (status === "left") {
    return (
      <Frame title="You've left the waitlist">
        <p className="text-lg text-muted-foreground">
          We've deleted your email and your place on the list. You can join again any time.
        </p>
      </Frame>
    );
  }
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
  if (query[LEAVE_PARAM] === "1") {
    return <Leave token={token} link={found.link} busy={status === "busy"} />;
  }
  if (found.link.state === "status") {
    // On the address the visitor came in on: a custom domain stays on it.
    const address = `${found.origin}/${found.link.formSlug}`;
    return (
      <Status
        entry={found.link}
        address={address}
        token={token}
        justConfirmed={status === "confirmed"}
      />
    );
  }
  if (status === null) {
    return (
      <Frame title="Confirming your email…">
        <form method="post" action="/verify/confirm" className="grid gap-3">
          <input type="hidden" name={LINK_TOKEN_PARAM} value={token} />
          <AutoConfirm />
          <noscript>
            <ConfirmButton />
          </noscript>
        </form>
        <noscript>
          <NotYou token={token} />
        </noscript>
      </Frame>
    );
  }
  return (
    <Frame title="Confirm your email">
      <p className="text-lg text-muted-foreground">
        Press the button to keep your spot on {found.link.formName}.
      </p>
      <form method="post" action="/verify/confirm" className="grid gap-3">
        <input type="hidden" name={LINK_TOKEN_PARAM} value={token} />
        <p role="alert" className="text-sm font-medium text-destructive">
          {status === "busy"
            ? "Too many tries. Wait a minute, then try again."
            : "That didn't go through. Press the button to try again."}
        </p>
        <ConfirmButton />
      </form>
      <NotYou token={token} />
    </Frame>
  );
}

function ConfirmButton() {
  return (
    <Button type="submit" size="lg" className="justify-self-start">
      Confirm my email
    </Button>
  );
}

function NotYou({ token }: { token: string }) {
  return (
    <p className="text-sm text-muted-foreground">
      Didn't sign up? <LeaveLink token={token}>Remove this email</LeaveLink>
    </p>
  );
}

/** Asks before the person leaves; the button posts the token to /verify/leave. */
function Leave({ token, link, busy }: { token: string; link: EntryLink; busy: boolean }) {
  const confirmed = link.state === "status";
  return (
    <Frame title={confirmed ? "Leave the waitlist?" : "Remove this email?"}>
      <p className="text-lg text-muted-foreground">
        {confirmed
          ? `This deletes your email and your place on the ${link.formName} waitlist. Friends you invited keep their places.`
          : `This deletes the signup for the ${link.formName} waitlist made with this email.`}
      </p>
      <form method="post" action="/verify/leave" className="grid gap-3">
        <input type="hidden" name={LINK_TOKEN_PARAM} value={token} />
        {busy ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            Too many tries. Wait a minute, then try again.
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="lg" variant="destructive">
            {confirmed ? "Leave the waitlist" : "Remove this email"}
          </Button>
          <a href={linkTo(token)} className={buttonVariants({ size: "lg", variant: "outline" })}>
            {confirmed ? "Keep my place" : "Go back"}
          </a>
        </div>
      </form>
    </Frame>
  );
}

function linkTo(token: string, leave = false): string {
  const query = new URLSearchParams({ [LINK_TOKEN_PARAM]: token });
  if (leave) query.set(LEAVE_PARAM, "1");
  return `/verify?${query}`;
}

function LeaveLink({ token, children }: { token: string; children: React.ReactNode }) {
  return (
    <a
      href={linkTo(token, true)}
      className="rounded-sm underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
    </a>
  );
}

type StatusEntry = Extract<EntryLink, { state: "status" }>;

function Status({
  entry,
  address,
  token,
  justConfirmed,
}: {
  entry: StatusEntry;
  /** The waitlist's own address on this host. */
  address: string;
  token: string;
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
          {entry.order === "friends" ? "Move up the list" : "Invite friends"}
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
        Keep the email we sent you: its link brings you back to this page. Changed your mind?{" "}
        <LeaveLink token={token}>Leave the waitlist</LeaveLink>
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

/** What this host's link shows, and the host's origin; null for anything else. */
async function findLink(token: string): Promise<{ link: EntryLink; origin: string } | null> {
  if (!VERIFY_TOKEN_PATTERN.test(token)) return null;
  const host = (await headers()).get("host");
  const site = pagesSite();
  const project = host ? await projectOfHost(site, host) : null;
  if (!host || !project) return null;
  const tokenHash = await hashVerifyToken(token);
  const link = await withPagesDb((db) => findEntryLink(db, project, tokenHash, new Date()));
  return link ? { link, origin: `${site.protocol}//${host}` } : null;
}
