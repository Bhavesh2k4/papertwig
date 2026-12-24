import { canManageWorkspace, FormId } from "@papertwig/core";
import {
  LEADERBOARD_SIZE,
  WAITLIST_PAGE_SIZE,
  WaitlistQuery,
} from "@papertwig/core/waitlist-owner";
import { extraResponses } from "@papertwig/db/extra-responses";
import { readWaitlistPage } from "@papertwig/db/waitlist-owner";
import { Alert, AlertDescription } from "@papertwig/ui/components/alert";
import { Badge } from "@papertwig/ui/components/badge";
import { buttonVariants } from "@papertwig/ui/components/button";
import { Card, CardContent } from "@papertwig/ui/components/card";
import { EmptyState } from "@papertwig/ui/components/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@papertwig/ui/components/table";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { heldOf } from "@/lib/held-notice.ts";
import { withWorkspace } from "@/lib/server.ts";
import { HeldNotice } from "../../../../held-notice";
import { formState } from "../../../../status-dot";
import { FormBar } from "../form-bar";
import { Leaderboard } from "./leaderboard";
import { RemoveEntry } from "./remove-entry";

export const metadata: Metadata = { title: "Waitlist" };
export const dynamic = "force-dynamic";

const when = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

const places = (n: number) => (n === 1 ? "1 place" : `${n} places`);

// A waitlist form's people for its owner (Phase 4 slice 6; ARCHITECTURE.md, Waitlist owner
// view): counts, the top referrers, and everyone in the order they get in, 50 a page,
// with Remove and a CSV export. Only waitlist forms have this page; any other form id, or
// another workspace's, is a 404 like any missing page.
export default async function WaitlistPage({
  params,
  searchParams,
}: {
  params: Promise<{ formId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parsed = FormId.safeParse((await params).formId);
  if (!parsed.success) notFound();
  const search = await searchParams;
  const { after } = WaitlistQuery.parse(search);
  const { page, extra, stopped, plan, owner } = await withWorkspace(async ({ db, workspace }) => ({
    page: await readWaitlistPage(workspace.id, db, {
      formId: parsed.data,
      after,
      limit: WAITLIST_PAGE_SIZE,
      leaders: LEADERBOARD_SIZE,
    }),
    ...(await extraResponses(db, workspace.id, workspace.plan)),
    plan: workspace.plan,
    // Export and Remove are the owner's (core canManageWorkspace); the routes check again.
    owner: canManageWorkspace(workspace.role),
  }));
  if (!page) notFound();

  const base = `/dashboard/forms/${page.form.id}/waitlist`;
  const waiting = page.joined - page.confirmed;
  const removed = search.removed === "1";

  return (
    <>
      <FormBar
        formId={page.form.id}
        name={page.form.name}
        kind="waitlist"
        state={formState(page.form.live, stopped)}
        current="waitlist"
      />
      <div className="mx-auto grid w-full max-w-6xl content-start gap-6 px-4 pt-6 pb-16 md:px-6 md:pt-8 xl:px-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-title font-extrabold">Waitlist</h2>
          {page.joined > 0 && owner ? (
            <a href={`${base}/export`} download className={buttonVariants({ variant: "outline" })}>
              Export CSV
            </a>
          ) : null}
        </div>

        {removed ? (
          <Alert>
            <AlertDescription role="status">
              Removed from the waitlist. Places update within a minute or so.
            </AlertDescription>
          </Alert>
        ) : null}

        <HeldNotice
          held={{ over: heldOf(extra, plan).over, signups: page.hidden, emails: page.held }}
          stopped={stopped}
          plan={plan}
          owner={owner}
        />

        {page.joined === 0 ? (
          <EmptyState
            plant="pitcher"
            title="No one has joined yet"
            description={
              page.form.live
                ? "People who join show up here, in the order they get in."
                : "Publish the waitlist, then share its link. People who join show up here."
            }
            action={
              <Link
                href={`/dashboard/forms/${page.form.id}?tab=share`}
                className={buttonVariants({ variant: "outline" })}
              >
                Share the waitlist
              </Link>
            }
          />
        ) : (
          <>
            <dl className="grid grid-cols-3 gap-3">
              {[
                ["Joined", page.joined],
                ["Confirmed", page.confirmed],
                ["To confirm", waiting],
              ].map(([label, n]) => (
                <div key={label} className="grid gap-1 rounded-xl border border-border bg-card p-4">
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className="font-display text-2xl font-extrabold tabular-nums">{n}</dd>
                </div>
              ))}
            </dl>
            <p className="text-sm text-muted-foreground">
              {page.boost > 0
                ? `Each friend who joins through a member's link and confirms moves that member up ${places(page.boost)}.`
                : "Referrals do not move anyone up on this waitlist."}
            </p>

            <Card variant="flat">
              <CardContent>
                <Leaderboard leaders={page.leaders} />
              </CardContent>
            </Card>

            <Card variant="flat">
              <CardContent className="grid gap-4">
                <h3 id="people-title" className="font-display text-lg font-bold">
                  Everyone, in the order they get in
                </h3>
                {page.rows.length === 0 ? (
                  <EmptyState
                    title="No more people"
                    description="You have reached the end of the list."
                    action={
                      <Link href={base} className={buttonVariants({ variant: "outline" })}>
                        Back to the start
                      </Link>
                    }
                  />
                ) : (
                  <Table aria-labelledby="people-title">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-16">Place</TableHead>
                        <TableHead>Email</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="max-md:hidden">Joined (UTC)</TableHead>
                        <TableHead>Referrals</TableHead>
                        <TableHead>
                          <span className="sr-only">Actions</span>
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {page.rows.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell className="tabular-nums">
                            {r.position ?? (
                              <>
                                <span aria-hidden>—</span>
                                <span className="sr-only">Not placed yet</span>
                              </>
                            )}
                          </TableCell>
                          <TableCell className="max-w-64 truncate font-medium" title={r.email}>
                            {r.email}
                          </TableCell>
                          <TableCell>
                            <Badge variant={r.verifiedAt ? "secondary" : "highlight"}>
                              {r.verifiedAt ? "Confirmed" : "To confirm"}
                            </Badge>
                          </TableCell>
                          <TableCell className="whitespace-nowrap max-md:hidden">
                            {when.format(r.joinedAt)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap tabular-nums">
                            {r.counted}
                            {r.pending > 0 ? (
                              <span className="text-muted-foreground">
                                {" "}
                                (+{r.pending} to confirm)
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell className="text-right">
                            {owner ? (
                              <RemoveEntry
                                formId={page.form.id}
                                entryId={r.id}
                                email={r.email}
                                after={after}
                              />
                            ) : null}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
                <p className="text-sm text-muted-foreground">
                  Places are worked out within a minute or so of each change. Until then, and until
                  someone confirms, their place shows as —.
                </p>
                {page.next !== null || after !== undefined ? (
                  <nav aria-label="Pages" className="flex justify-between gap-2">
                    {after !== undefined ? (
                      <Link
                        href={base}
                        className={buttonVariants({ variant: "outline", size: "sm" })}
                      >
                        First page
                      </Link>
                    ) : (
                      <span />
                    )}
                    {page.next !== null ? (
                      <Link
                        href={`${base}?after=${page.next}`}
                        className={buttonVariants({ variant: "outline", size: "sm" })}
                      >
                        Next
                      </Link>
                    ) : null}
                  </nav>
                ) : null}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </>
  );
}
