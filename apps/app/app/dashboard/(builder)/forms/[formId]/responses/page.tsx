import { canManageWorkspace, FormId } from "@papertwig/core";
import {
  answerSummary,
  INBOX_PAGE_SIZE,
  InboxQuery,
  inboxColumns,
  SEARCH_MAX,
} from "@papertwig/core/inbox";
import { extraResponses } from "@papertwig/db/extra-responses";
import { listSubmissions } from "@papertwig/db/submission";
import { Button, buttonVariants } from "@papertwig/ui/components/button";
import { Card, CardContent } from "@papertwig/ui/components/card";
import { EmptyState } from "@papertwig/ui/components/empty-state";
import { Input } from "@papertwig/ui/components/input";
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
import { LocalTime } from "../../../../local-time";
import { formState } from "../../../../status-dot";
import { FormBar } from "../form-bar";
import { ResponseActions, SelectAll } from "./response-actions";

export const metadata: Metadata = { title: "Responses" };
export const dynamic = "force-dynamic";

const BULK = "responses-bulk";

// A form's responses (Phase 3 slice 8): Inbox and Spam, newest first, 25 a page, searched
// on the server, and the Inbox as CSV (Phase 5 slice 3). Responses past the plan's cap are
// locked and only counted here, until an upgrade unlocks them (PRODUCT.md).
export default async function ResponsesPage({
  params,
  searchParams,
}: {
  params: Promise<{ formId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parsed = FormId.safeParse((await params).formId);
  if (!parsed.success) notFound();
  const query = InboxQuery.parse(await searchParams);
  const { page, extra, stopped, plan, owner } = await withWorkspace(async ({ db, workspace }) => ({
    page: await listSubmissions(workspace.id, db, {
      formId: parsed.data,
      ...query,
      limit: INBOX_PAGE_SIZE,
    }),
    ...(await extraResponses(db, workspace.id, workspace.plan)),
    plan: workspace.plan,
    // Export and Delete are the owner's (core canManageWorkspace); both check again.
    owner: canManageWorkspace(workspace.role),
  }));
  if (!page) notFound();

  const base = `/dashboard/forms/${page.form.id}/responses`;
  const href = (over: Partial<{ view: string; q: string; before: string }>) => {
    const p = new URLSearchParams();
    const view = over.view ?? query.view;
    const q = over.q ?? query.q;
    if (view !== "inbox") p.set("view", view);
    if (q) p.set("q", q);
    if (over.before) p.set("before", over.before);
    const s = p.toString();
    return s ? `${base}?${s}` : base;
  };
  const columns = inboxColumns(page.form.live);
  const searching = query.q !== "";

  return (
    <>
      <FormBar
        formId={page.form.id}
        name={page.form.name}
        kind={page.form.kind}
        state={formState(page.form.live !== null, stopped)}
        current="responses"
      />
      <div className="mx-auto grid w-full max-w-6xl content-start gap-6 px-4 pt-6 pb-16 md:px-6 md:pt-8 xl:px-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-title font-extrabold">Responses</h2>
          {/* The whole Inbox (Phase 5 slice 3), so only offered on it, unsearched. */}
          {query.view === "inbox" && !searching && page.rows.length > 0 && owner ? (
            <a href={`${base}/export`} download className={buttonVariants({ variant: "outline" })}>
              Export CSV
            </a>
          ) : null}
        </div>

        <HeldNotice
          held={{ over: heldOf(extra, plan).over, responses: page.hidden }}
          stopped={stopped}
          plan={plan}
          owner={owner}
        />

        <div className="flex flex-wrap items-end justify-between gap-3">
          <nav
            aria-label="Folders"
            className="flex gap-0.5 rounded-[9px] border border-border bg-card p-[3px]"
          >
            {(["inbox", "spam"] as const).map((v) => (
              <Link
                key={v}
                href={href({ view: v, q: "" })}
                aria-current={query.view === v ? "page" : undefined}
                className={buttonVariants({
                  variant: query.view === v ? "secondary" : "ghost",
                  size: "sm",
                })}
              >
                {v === "inbox" ? "Inbox" : "Spam"}
              </Link>
            ))}
          </nav>
          <search className="w-full sm:w-auto">
            <form action={base} className="flex gap-2">
              {query.view !== "inbox" ? (
                <input type="hidden" name="view" value={query.view} />
              ) : null}
              <label htmlFor="response-search" className="sr-only">
                Search answers
              </label>
              <Input
                id="response-search"
                type="search"
                name="q"
                defaultValue={query.q}
                maxLength={SEARCH_MAX}
                placeholder="Search answers"
                className="sm:w-64"
              />
              <Button type="submit" variant="outline">
                Search
              </Button>
            </form>
          </search>
        </div>

        {page.rows.length === 0 ? (
          <EmptyState
            plant="pitcher"
            title={
              searching
                ? "No responses match"
                : query.before
                  ? "No more responses"
                  : query.view === "spam"
                    ? "No spam"
                    : "No responses yet"
            }
            description={
              searching
                ? `Nothing in ${query.view === "spam" ? "Spam" : "the Inbox"} contains “${query.q}”.`
                : query.before
                  ? "You have reached the end of the list."
                  : query.view === "spam"
                    ? "Responses caught by the spam check, or that you move here, show up here."
                    : "Responses show up here as soon as someone submits the published form."
            }
            action={
              searching || query.before ? (
                <Link href={href({ q: "" })} className={buttonVariants({ variant: "outline" })}>
                  {searching ? "Clear search" : "Back to newest"}
                </Link>
              ) : undefined
            }
          />
        ) : (
          <Card variant="flat">
            <CardContent className="grid gap-4">
              <ResponseActions
                formName={BULK}
                formId={page.form.id}
                view={query.view}
                canDelete={owner}
              />
              <Table aria-label={query.view === "spam" ? "Spam" : "Responses"}>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-8">
                      <SelectAll formName={BULK} />
                    </TableHead>
                    <TableHead>Received</TableHead>
                    {columns.map((q) => (
                      <TableHead key={q.id} className="max-w-48 truncate">
                        {q.label}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {page.rows.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell>
                        <input
                          type="checkbox"
                          name="ids"
                          value={r.id}
                          form={BULK}
                          id={`pick-${r.id}`}
                          aria-label="Select the response of"
                          aria-labelledby={`pick-${r.id} when-${r.id}`}
                          className="size-4 accent-primary"
                        />
                      </TableCell>
                      <TableCell>
                        <Link
                          id={`when-${r.id}`}
                          href={`${base}/${r.id}`}
                          className="font-medium underline-offset-4 hover:underline"
                        >
                          <LocalTime at={r.createdAt} show="dateTime" />
                        </Link>
                      </TableCell>
                      {columns.map((q) => (
                        <TableCell key={q.id} className="max-w-48 truncate">
                          {answerSummary(q, r.answers[q.id])}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {page.next || query.before ? (
                <nav aria-label="Pages" className="flex justify-between gap-2">
                  {query.before ? (
                    <Link
                      href={href({})}
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                    >
                      Newest
                    </Link>
                  ) : (
                    <span />
                  )}
                  {page.next ? (
                    <Link
                      href={href({ before: page.next })}
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                    >
                      Older
                    </Link>
                  ) : null}
                </nav>
              ) : null}
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
