import { canManageWorkspace, FormId } from "@papertwig/core";
import { SEARCH_MAX } from "@papertwig/core/inbox";
import { WAITLIST_PAGE_SIZE, WaitlistQuery } from "@papertwig/core/waitlist-owner";
import { extraResponses } from "@papertwig/db/extra-responses";
import { closedForms } from "@papertwig/db/form";
import { readWaitlistPage } from "@papertwig/db/waitlist-owner";
import { Alert, AlertDescription } from "@papertwig/ui/components/alert";
import { buttonVariants } from "@papertwig/ui/components/button";
import { EmptyState } from "@papertwig/ui/components/empty-state";
import { cn } from "@papertwig/ui/lib/utils";
import { DownloadIcon, SearchIcon, XIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { heldOf } from "@/lib/held-notice.ts";
import { withWorkspace } from "@/lib/server.ts";
import { HeldNotice } from "../../../../held-notice";
import { formState } from "../../../../status-dot";
import { fieldLook } from "../builder/setting-row";
import { FormBar } from "../form-bar";
import { OrderChoice } from "./order-choice";
import { People } from "./people";

export const metadata: Metadata = { title: "Waitlist" };
export const dynamic = "force-dynamic";

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

// A waitlist form's people for its owner (Phase 4 slice 6; owner's pick, 2026-12-25;
// ARCHITECTURE.md, Waitlist owner view): how many, who gets in first, and everyone in the order
// they get in, 25 a page, with a search and a CSV export. Only waitlist forms have this page; any
// other form id, or another workspace's, is a 404 like any missing page.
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
  const { page: at, q } = WaitlistQuery.parse(search);
  const { page, extra, stopped, closed, plan, owner } = await withWorkspace(
    async ({ db, workspace }) => ({
      page: await readWaitlistPage(workspace.id, db, {
        formId: parsed.data,
        skip: (at - 1) * WAITLIST_PAGE_SIZE,
        q,
        limit: WAITLIST_PAGE_SIZE,
      }),
      ...(await extraResponses(db, workspace.id, workspace.plan)),
      closed: (await closedForms(workspace.id, db)).has(parsed.data),
      plan: workspace.plan,
      // Export and Remove are the owner's (core canManageWorkspace); the routes check again.
      owner: canManageWorkspace(workspace.role),
    }),
  );
  if (!page) notFound();

  const base = `/dashboard/forms/${page.form.id}/waitlist`;
  const removed = Number(one(search.removed)) || 0;
  const pageHref = (n: number) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (n > 1) p.set("page", String(n));
    return p.size ? `${base}?${p}` : base;
  };
  const from = (at - 1) * WAITLIST_PAGE_SIZE + 1;
  const to = from + page.rows.length - 1;
  const head = (
    <div className="flex min-h-14 flex-wrap items-center gap-x-5 sm:justify-end gap-y-2.5 border-b border-border bg-background px-[18px] py-2.5">
      {page.joined > 0 ? (
        <dl className="mr-auto flex gap-5 text-[0.8125rem]">
          {[
            ["confirmed", page.confirmed],
            ["to confirm", page.joined - page.confirmed],
          ].map(([label, n]) => (
            <div key={label} className="flex items-baseline gap-1.5">
              <dt className="order-2 text-muted-foreground">{label}</dt>
              <dd className="text-[0.9375rem] font-semibold tabular-nums">{n}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {page.joined > 0 ? (
        <search className="max-sm:order-last max-sm:w-full">
          <form action={base} className="relative">
            <label htmlFor="waitlist-search" className="sr-only">
              Find an email
            </label>
            <SearchIcon
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-subtle-foreground"
            />
            <input
              key={q}
              id="waitlist-search"
              name="q"
              type="search"
              defaultValue={q}
              maxLength={SEARCH_MAX}
              placeholder="Find an email"
              className={cn(fieldLook, "w-full pr-9 pl-8 sm:w-60")}
            />
            {q ? (
              <Link
                href={base}
                aria-label="Show everyone"
                className="absolute inset-y-0 right-0 grid w-9 place-items-center rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                <XIcon aria-hidden className="size-3.5" />
              </Link>
            ) : null}
          </form>
        </search>
      ) : null}
      <OrderChoice formId={page.form.id} order={page.order} />
      {page.joined > 0 && owner ? (
        <a
          href={`${base}/export`}
          download
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <DownloadIcon aria-hidden /> <span className="sr-only">Export</span> CSV
        </a>
      ) : null}
    </div>
  );

  return (
    <>
      <FormBar
        formId={page.form.id}
        name={page.form.name}
        kind="waitlist"
        state={formState(page.form.live, stopped || closed)}
        current="waitlist"
      />
      <div className="mx-auto grid w-full max-w-[1120px] grid-cols-[minmax(0,1fr)] content-start gap-4 px-4 pt-6 pb-16 md:px-8 md:pt-8">
        <h2 className="sr-only">Waitlist</h2>
        {removed > 0 ? (
          <Alert>
            <AlertDescription role="status">
              {removed === 1 ? "Removed." : `${removed} people removed.`} Places update in a minute.
            </AlertDescription>
          </Alert>
        ) : null}

        <HeldNotice
          held={{ over: heldOf(extra, plan).over, signups: page.hidden, emails: page.held }}
          stopped={stopped}
          plan={plan}
          owner={owner}
        />

        <div className="overflow-hidden rounded-sm border border-border bg-card">
          {head}
          {page.joined === 0 ? (
            <EmptyState
              plant="pitcher"
              className="rounded-none border-0"
              title="No one has joined yet"
              description={
                page.form.live
                  ? "Share the link to get your first signups."
                  : "Publish the waitlist, then share its link."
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
          ) : page.rows.length === 0 ? (
            <p className="px-[18px] py-8 text-center text-sm text-muted-foreground">
              {q ? `No one matches “${q}”. ` : "No more people. "}
              <Link
                href={base}
                className="font-medium text-foreground underline underline-offset-4"
              >
                Show everyone
              </Link>
            </p>
          ) : (
            <People rows={page.rows} formId={page.form.id} owner={owner} page={at} q={q} />
          )}
          {page.rows.length > 0 && page.matched > page.rows.length ? (
            <nav
              aria-label="Pages"
              className="flex flex-wrap items-center gap-2 border-t border-border bg-background px-[18px] py-2.5"
            >
              <p className="mr-auto text-[0.8125rem] text-muted-foreground tabular-nums">
                {from}–{to} of {page.matched}
              </p>
              {at > 1 ? (
                <Link
                  href={pageHref(at - 1)}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Previous
                </Link>
              ) : null}
              {to < page.matched ? (
                <Link
                  href={pageHref(at + 1)}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Next
                </Link>
              ) : null}
            </nav>
          ) : null}
        </div>
      </div>
    </>
  );
}
