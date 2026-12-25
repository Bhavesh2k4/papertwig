import { canManageWorkspace, FormId } from "@papertwig/core";
import { questionName } from "@papertwig/core/form-edit";
import {
  answerSummary,
  INBOX_PAGE_SIZE,
  InboxQuery,
  responseLines,
  SEARCH_MAX,
} from "@papertwig/core/inbox";
import { extraResponses } from "@papertwig/db/extra-responses";
import { getSubmission, listSubmissions } from "@papertwig/db/submission";
import { responseTestimonial } from "@papertwig/db/testimonial-from-response";
import { buttonVariants } from "@papertwig/ui/components/button";
import { EmptyState } from "@papertwig/ui/components/empty-state";
import { cn } from "@papertwig/ui/lib/utils";
import { ArrowLeftIcon, DownloadIcon, ListIcon, SearchIcon, Table2Icon, XIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { heldOf } from "@/lib/held-notice.ts";
import { withWorkspace } from "@/lib/server.ts";
import { HeldNotice } from "../../../../held-notice";
import { formState } from "../../../../status-dot";
import { fieldLook } from "../builder/setting-row";
import { FormBar } from "../form-bar";
import { Browse } from "./browse";
import { Opened } from "./opened";

export const metadata: Metadata = { title: "Responses" };
export const dynamic = "force-dynamic";

const SWITCH = "flex rounded-sm border border-border bg-card p-0.5";
const OPTION =
  "inline-flex h-7 items-center gap-1.5 rounded-[3px] px-2.5 text-[0.8125rem] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current]:bg-accent aria-[current]:font-medium aria-[current]:text-foreground pointer-coarse:h-10";

// A form's responses (Phase 3 slice 8; owner's pick, 2026-12-25): Inbox and Spam, newest first,
// 25 a page, searched on the server, as a list with one opened beside it or as a table, and the
// Inbox as CSV (Phase 5 slice 3). Only the opened one is read in full. Responses past the plan's
// cap are locked and only counted here, until an upgrade unlocks them (PRODUCT.md).
export default async function ResponsesPage({
  params,
  searchParams,
}: {
  params: Promise<{ formId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parsed = FormId.safeParse((await params).formId);
  if (!parsed.success) notFound();
  const formId = parsed.data;
  const query = InboxQuery.parse(await searchParams);
  const { view, q, page: at, as } = query;
  const { page, opened, made, extra, stopped, plan, owner } = await withWorkspace(
    async ({ db, workspace }) => {
      const page = await listSubmissions(workspace.id, db, {
        formId,
        view,
        q,
        skip: (at - 1) * INBOX_PAGE_SIZE,
        limit: INBOX_PAGE_SIZE,
      });
      // The one asked for, if it is still in this view; else the list opens its first.
      const read = async (id: string | undefined) => {
        const r = id ? await getSubmission(workspace.id, db, formId, id) : null;
        return r && (r.status === "spam") === (view === "spam") ? r : null;
      };
      const opened =
        (await read(query.open)) ?? (as === "list" ? await read(page?.rows[0]?.id) : null);
      return {
        page,
        opened,
        made: opened ? await responseTestimonial(workspace.id, db, formId, opened.id) : null,
        ...(await extraResponses(db, workspace.id, workspace.plan)),
        plan: workspace.plan,
        // Export and Delete are the owner's (core canManageWorkspace); both check again.
        owner: canManageWorkspace(workspace.role),
      };
    },
  );
  if (!page) notFound();

  const base = `/dashboard/forms/${page.form.id}/responses`;
  const href = (over: Partial<InboxQuery>) => {
    const to = { view, q, page: at, as, ...over };
    const p = new URLSearchParams();
    if (to.view !== "inbox") p.set("view", to.view);
    if (to.q) p.set("q", to.q);
    if (to.page > 1) p.set("page", String(to.page));
    if (to.as !== "list") p.set("as", to.as);
    if (to.open) p.set("open", to.open);
    return p.size ? `${base}?${p}` : base;
  };
  const questions = page.form.live?.questions ?? page.rows[0]?.questions ?? [];
  const columns = questions.map((c) => ({ id: c.id, name: questionName(c), type: c.type }));
  const rows = page.rows.map((r) => {
    const lines = responseLines(r.questions, r.answers);
    return {
      id: r.id,
      at: r.createdAt,
      who: lines.who ?? "No answers",
      next: lines.next,
      href: href({ open: r.id }),
      cells: as === "table" ? questions.map((c) => answerSummary(c, r.answers[c.id])) : [],
    };
  });
  const nth = rows.findIndex((r) => r.id === opened?.id);
  const from = (at - 1) * INBOX_PAGE_SIZE + 1;
  const to = from + rows.length - 1;
  const spam = view === "spam";

  const folders = (
    <nav aria-label="Folders" className={cn(SWITCH, "mr-auto")}>
      {(["inbox", "spam"] as const).map((v) => (
        <Link
          key={v}
          href={href({ view: v, q: "", page: 1 })}
          aria-current={view === v ? "page" : undefined}
          className={OPTION}
        >
          {v === "inbox" ? "Inbox" : "Spam"}
          <span className="font-normal text-muted-foreground tabular-nums">{page.counts[v]}</span>
        </Link>
      ))}
    </nav>
  );
  const tools = (
    <>
      <search className="max-sm:order-1 max-sm:min-w-0 max-sm:flex-1">
        <form action={base} className="relative">
          {spam ? <input type="hidden" name="view" value="spam" /> : null}
          {as === "table" ? <input type="hidden" name="as" value="table" /> : null}
          <label htmlFor="response-search" className="sr-only">
            Search answers
          </label>
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-subtle-foreground"
          />
          <input
            key={q}
            id="response-search"
            name="q"
            type="search"
            defaultValue={q}
            maxLength={SEARCH_MAX}
            placeholder="Search answers"
            className={cn(fieldLook, "w-full pr-9 pl-8 sm:w-52")}
          />
          {q ? (
            <Link
              href={href({ q: "", page: 1 })}
              aria-label="Clear search"
              className="absolute inset-y-0 right-0 grid w-9 place-items-center rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <XIcon aria-hidden className="size-3.5" />
            </Link>
          ) : null}
        </form>
      </search>
      <nav aria-label="Layout" className={SWITCH}>
        {(["list", "table"] as const).map((v) => (
          <Link
            key={v}
            href={href({ as: v })}
            aria-current={as === v ? "page" : undefined}
            className={OPTION}
          >
            {v === "list" ? (
              <ListIcon aria-hidden className="size-3.5" />
            ) : (
              <Table2Icon aria-hidden className="size-3.5" />
            )}
            {v === "list" ? "List" : "Table"}
          </Link>
        ))}
      </nav>
      {/* The whole Inbox (Phase 5 slice 3), so only offered on it, unsearched. */}
      {!spam && !q && rows.length > 0 && owner ? (
        <a
          href={`${base}/export`}
          download
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "max-sm:order-3")}
        >
          <DownloadIcon aria-hidden /> <span className="sr-only">Export</span>{" "}
          <span className="max-sm:sr-only">CSV</span>
        </a>
      ) : null}
    </>
  );
  const empty =
    q || at > 1 ? (
      <p className="px-[18px] py-8 text-center text-sm text-muted-foreground">
        {q ? `Nothing matches “${q}”. ` : "No more responses. "}
        <Link
          href={href({ q: "", page: 1 })}
          className="font-medium text-foreground underline underline-offset-4"
        >
          Show all
        </Link>
      </p>
    ) : (
      <EmptyState
        plant="pitcher"
        className="rounded-none border-0"
        title={spam ? "No spam" : "No responses yet"}
        description={
          spam
            ? "What the spam check catches, or you move here, shows up here."
            : page.form.live
              ? "Share the link to get your first."
              : "Publish the form, then share its link."
        }
        action={
          spam ? undefined : (
            <Link
              href={`/dashboard/forms/${page.form.id}?tab=share`}
              className={buttonVariants({ variant: "outline" })}
            >
              Share the form
            </Link>
          )
        }
      />
    );
  const pager =
    page.matched > rows.length ? (
      <nav
        aria-label="Pages"
        className="flex flex-wrap items-center gap-2 border-t border-border bg-background px-[18px] py-2.5"
      >
        <p className="mr-auto text-[0.8125rem] text-muted-foreground tabular-nums">
          {from}–{to} of {page.matched.toLocaleString("en-US")}
        </p>
        {at > 1 ? (
          <Link
            href={href({ page: at - 1 })}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Previous
          </Link>
        ) : null}
        {to < page.matched ? (
          <Link
            href={href({ page: at + 1 })}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Next
          </Link>
        ) : null}
      </nav>
    ) : null;

  return (
    <>
      <FormBar
        formId={page.form.id}
        name={page.form.name}
        kind={page.form.kind}
        state={formState(page.form.live !== null, stopped)}
        current="responses"
      />
      <div className="mx-auto grid w-full max-w-[1120px] grid-cols-[minmax(0,1fr)] content-start gap-4 px-4 pt-6 pb-16 md:px-8 md:pt-8">
        <h2 className="sr-only">Responses</h2>
        <HeldNotice
          held={{ over: heldOf(extra, plan).over, responses: page.hidden }}
          stopped={stopped}
          plan={plan}
          owner={owner}
        />
        <Browse
          // Ticks and the last action's message belong to this list.
          key={href({})}
          formId={page.form.id}
          view={view}
          as={as}
          rows={rows}
          columns={columns}
          canDelete={owner}
          openId={opened?.id ?? null}
          chosen={opened !== null && opened.id === query.open}
          closeHref={href({})}
          folders={folders}
          tools={tools}
          opened={
            opened ? (
              <Opened
                r={opened}
                made={made}
                columns={as === "list" ? 2 : 1}
                back={
                  as === "list" ? (
                    <Link
                      href={href({})}
                      className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline lg:hidden"
                    >
                      <ArrowLeftIcon aria-hidden className="size-4" /> {spam ? "Spam" : "Inbox"}
                    </Link>
                  ) : null
                }
                prev={rows[nth - 1]?.href ?? null}
                next={nth < 0 ? null : (rows[nth + 1]?.href ?? null)}
              />
            ) : null
          }
          empty={empty}
          pager={pager}
        />
      </div>
    </>
  );
}
