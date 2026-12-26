import { canManageWorkspace, formUrl, pagesHost } from "@papertwig/core";
import { timeAgo } from "@papertwig/core/dashboard";
import { formFigures, lastDays } from "@papertwig/core/overview";
import { formResponseStats } from "@papertwig/db/activity";
import { extraResponses } from "@papertwig/db/extra-responses";
import { closedForms, listForms } from "@papertwig/db/form";
import { projectResponseDays, projectVisitDays } from "@papertwig/db/overview";
import { buttonVariants } from "@papertwig/ui/components/button";
import { Table, TableBody, TableHead, TableHeader, TableRow } from "@papertwig/ui/components/table";
import { cn } from "@papertwig/ui/lib/utils";
import { PlantMark } from "@papertwig/ui/marks";
import { PlusIcon, SearchIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { pagesSite } from "@/lib/server.ts";
import { NEW_FORM_LINK, projectHref } from "../../../../nav";
import { PageFrame } from "../../../../page-frame";
import { withProject } from "../../../../project-context";
import { FORM_STATES, type FormState, formState } from "../../../../status-dot";
import { NewFormRow } from "../../../forms/new-form-row";
import { FormRow, ROW_DAYS } from "./form-row";

export const metadata: Metadata = { title: "Pitcher Forms" };
export const dynamic = "force-dynamic";

type Filter = "all" | FormState;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

// One project's forms (Pitcher Forms): the statuses as cells and a name filter along the top of
// the frame, then a row per form.
export default async function FormsPage({
  params: route,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await route;
  const params = await searchParams;
  const q = one(params.q).trim().slice(0, 100);
  const now = new Date();
  const from = lastDays(now, ROW_DAYS * 2)[0] ?? "";
  const { forms, project, stats, days, owner, stopped, closed } = await withProject(
    slug,
    async ({ db, workspace, project }) => ({
      owner: canManageWorkspace(workspace.role),
      forms: (await listForms(workspace.id, db)).filter((f) => f.projectId === project.id),
      project,
      stats: await formResponseStats(workspace.id, db),
      days: {
        responses: await projectResponseDays(workspace.id, db, project.id, from),
        visits: await projectVisitDays(workspace.id, db, project.id, from),
      },
      // Too many extra responses close every published form at once; a form's own settings, that one.
      stopped: (await extraResponses(db, workspace.id, workspace.plan)).stopped,
      closed: await closedForms(workspace.id, db),
    }),
  );
  const stateOf = (f: { id: string; status: string }) =>
    formState(f.status === "published", stopped || closed.has(f.id));
  const filters: readonly Filter[] = [
    "all",
    ...(stopped ? [] : (["live"] as const)),
    ...(forms.some((f) => stateOf(f) === "closed") ? (["closed"] as const) : []),
    "draft",
  ];
  const filter = filters.find((f) => f === params.status) ?? "all";
  const base = projectHref(project.slug, "/forms");
  const site = pagesSite();
  const host = pagesHost(site, project.slug);
  // ?new=1 or ?new=waitlist opens the new row; a project has one waitlist.
  const opens =
    params.new === "1"
      ? "blank"
      : params.new === "waitlist" && !forms.some((f) => f.kind === "waitlist")
        ? "waitlist"
        : null;

  const countOf = (f: Filter) =>
    f === "all" ? forms.length : forms.filter((form) => stateOf(form) === f).length;
  const needle = q.toLowerCase();
  const shown = forms.filter(
    (f) =>
      (filter === "all" || stateOf(f) === filter) &&
      (needle === "" || f.name.toLowerCase().includes(needle)),
  );
  const href = (status: Filter) => {
    const p = new URLSearchParams();
    if (status !== "all") p.set("status", status);
    if (q) p.set("q", q);
    const s = p.toString();
    return s ? `${base}?${s}` : base;
  };

  const newLink = (size: "sm" | "default", className?: string) => (
    <Link
      id={NEW_FORM_LINK}
      href={`${base}?new=1`}
      scroll={false}
      className={cn(buttonVariants({ size }), className)}
    >
      <PlusIcon aria-hidden strokeWidth={2.2} />
      <span className={cn(size === "sm" && "max-sm:sr-only")}>New form</span>
    </Link>
  );

  return (
    <PageFrame
      // With no forms yet, the empty state's button is the way to start.
      actions={forms.length > 0 ? newLink("sm") : null}
    >
      <div data-tool="forms" className="grid gap-6">
        {forms.length === 0 && !opens ? (
          <div className="mt-12 flex flex-col items-center text-center">
            <PlantMark plant="pitcher" size={128} />
            <h2 className="mt-5 font-display text-2xl font-extrabold tracking-[-0.03em]">
              No forms yet
            </h2>
            <p className="mt-2 max-w-sm text-sm text-pretty text-muted-foreground">
              Build one, publish it and share its link. Each form gets its own address on{" "}
              <span className="font-medium text-foreground">{host}</span>.
            </p>
            {newLink("default", "mt-6")}
          </div>
        ) : (
          <div className="overflow-hidden rounded-sm border border-border bg-card">
            <div className="flex border-b border-border bg-background">
              <nav aria-label="Filter by status" className="flex">
                {filters.map((f) => (
                  <Link
                    key={f}
                    href={href(f)}
                    aria-current={filter === f ? "page" : undefined}
                    className={cn(
                      "inline-flex h-11 items-center gap-1.5 border-r border-border px-3.5 text-[0.8125rem] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:px-[18px]",
                      // The open one covers the line below it.
                      filter === f &&
                        "bg-card font-medium text-foreground shadow-[0_1px_0_var(--card)]",
                    )}
                  >
                    {f === "all" ? "All" : f === "draft" ? "Drafts" : FORM_STATES[f]}
                    <span className="text-subtle-foreground tabular-nums">{countOf(f)}</span>
                  </Link>
                ))}
              </nav>
              <search className="ml-auto min-w-0 max-sm:flex-1">
                <form action={base} className="relative h-full">
                  {filter !== "all" ? <input type="hidden" name="status" value={filter} /> : null}
                  <label htmlFor="form-filter" className="sr-only">
                    Find a form
                  </label>
                  <SearchIcon
                    aria-hidden
                    className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-subtle-foreground"
                  />
                  <input
                    id="form-filter"
                    name="q"
                    type="search"
                    defaultValue={q}
                    placeholder="Find a form"
                    className="h-full w-full bg-transparent pr-3 pl-8.5 text-[0.8125rem] outline-none placeholder:text-subtle-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:w-48"
                  />
                </form>
              </search>
            </div>
            {opens ? (
              <NewFormRow
                key={opens}
                projectId={project.id}
                host={host}
                taken={forms.map((f) => f.slug)}
                template={opens}
                closeHref={href(filter)}
              />
            ) : null}
            {forms.length === 0 ? null : shown.length === 0 ? (
              <p className="px-[18px] py-8 text-center text-sm text-muted-foreground">
                No forms match.
              </p>
            ) : (
              <Table aria-label="Forms">
                <TableHeader className="sr-only">
                  <TableRow>
                    <TableHead>Form</TableHead>
                    <TableHead>Last {ROW_DAYS} days</TableHead>
                    <TableHead>Responses</TableHead>
                    <TableHead>Finished</TableHead>
                    <TableHead>Last response</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody
                  // Out of the way while a new form is named, and back when pointed at.
                  className={cn(
                    opens &&
                      "opacity-45 transition-opacity focus-within:opacity-100 hover:opacity-100",
                  )}
                >
                  {shown.map((f) => {
                    const { responses, completion } = formFigures(now, ROW_DAYS, f.id, days);
                    const lastAt = stats.get(f.id)?.lastAt;
                    return (
                      <FormRow
                        key={f.id}
                        form={f}
                        state={stateOf(f)}
                        link={
                          f.status === "published"
                            ? {
                                host,
                                url: formUrl(site, f.projectSlug, f.slug),
                              }
                            : null
                        }
                        responses={responses}
                        completion={completion}
                        last={lastAt ? timeAgo(lastAt, now) : null}
                        canDelete={owner}
                      />
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </div>
        )}
      </div>
    </PageFrame>
  );
}
