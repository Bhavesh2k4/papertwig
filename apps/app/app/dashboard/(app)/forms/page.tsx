import { formUrl } from "@papertwig/core";
import { timeAgo } from "@papertwig/core/dashboard";
import { formResponseStats } from "@papertwig/db/activity";
import { listForms } from "@papertwig/db/form";
import { listProjects } from "@papertwig/db/project";
import { Bird } from "@papertwig/ui/bird";
import { Badge } from "@papertwig/ui/components/badge";
import { Button, buttonVariants } from "@papertwig/ui/components/button";
import { EmptyState } from "@papertwig/ui/components/empty-state";
import { PageHeader } from "@papertwig/ui/components/page-header";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@papertwig/ui/components/table";
import { cn } from "@papertwig/ui/lib/utils";
import { PlusIcon, SearchIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { pagesSite, withWorkspace } from "@/lib/server.ts";
import { CopyButton } from "../../copy-button";
import { toolItems } from "../../nav";
import { StatusDot } from "../../status-dot";
import { ToolTile } from "../../tool-tile";
import { FormRowActions } from "./form-row-actions";
import { NewFormDialog } from "./new-form-dialog";
import { TEMPLATE_CARDS, TemplateIcon, TemplateText } from "./template-cards";

export const metadata: Metadata = { title: "Magpie Forms" };
export const dynamic = "force-dynamic";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "live", label: "Live" },
  { key: "draft", label: "Draft" },
] as const;
type Filter = (typeof FILTERS)[number]["key"];

const number = new Intl.NumberFormat("en-GB");
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export default async function FormsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const filter: Filter = FILTERS.find((f) => f.key === params.status)?.key ?? "all";
  const q = one(params.q).trim().slice(0, 100);
  const { forms, projects, stats } = await withWorkspace(async ({ db, workspace }) => ({
    forms: await listForms(workspace.id, db),
    projects: await listProjects(workspace.id, db),
    stats: await formResponseStats(workspace.id, db),
  }));
  const item = toolItems.find((t) => t.tool === "forms");
  const site = pagesSite();
  const now = new Date();
  const choices = projects.map((p) => ({ id: p.id, name: p.name }));

  const counts = {
    all: forms.length,
    live: forms.filter((f) => f.status === "published").length,
    draft: forms.filter((f) => f.status !== "published").length,
  };
  const needle = q.toLowerCase();
  const shown = forms.filter(
    (f) =>
      (filter === "all" || (filter === "live") === (f.status === "published")) &&
      (needle === "" || f.name.toLowerCase().includes(needle)),
  );
  const href = (status: Filter) => {
    const p = new URLSearchParams();
    if (status !== "all") p.set("status", status);
    if (q) p.set("q", q);
    const s = p.toString();
    return s ? `/dashboard/forms?${s}` : "/dashboard/forms";
  };

  const newButton = (
    <Button>
      <PlusIcon aria-hidden strokeWidth={2.2} />
      New form
    </Button>
  );

  return (
    <div data-tool="forms" className="grid gap-6">
      <PageHeader
        icon={<ToolTile tool="forms" size="lg" />}
        title={item?.label}
        action={
          // With no forms yet, the template cards below are the way to start.
          projects.length > 0 && forms.length > 0 ? (
            <NewFormDialog
              projects={choices}
              defaultOpen={params.new === "1"}
              trigger={newButton}
            />
          ) : null
        }
      />

      {projects.length === 0 ? (
        <EmptyState
          bird="magpie"
          title="Create a project first"
          description="A form lives in a project, under the project's address."
          action={
            <Link href="/dashboard/projects?new=1" className={buttonVariants()}>
              Go to Projects
            </Link>
          }
        />
      ) : forms.length === 0 ? (
        <div className="mt-12 flex flex-col items-center text-center">
          <Bird bird="magpie" size={128} alt="" />
          <h2 className="mt-5 font-display text-2xl font-extrabold tracking-[-0.03em]">
            No forms yet
          </h2>
          <div className="mt-6 flex w-full flex-wrap justify-center gap-3.5">
            {TEMPLATE_CARDS.map((c) => (
              <NewFormDialog
                key={c.template}
                projects={choices}
                template={c.template}
                defaultOpen={params.new === "1" && c.template === "blank"}
                trigger={
                  <button
                    type="button"
                    className="flex w-full max-w-60 flex-col gap-3.5 rounded-xl border border-border bg-card p-[18px] text-left transition-colors outline-none hover:border-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <TemplateIcon template={c.template} />
                    <TemplateText title={c.title} description={c.description} />
                  </button>
                }
              />
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <nav
              aria-label="Filter by status"
              className="flex gap-0.5 rounded-[9px] border border-border bg-card p-[3px]"
            >
              {FILTERS.map((f) => (
                <Link
                  key={f.key}
                  href={href(f.key)}
                  aria-current={filter === f.key ? "page" : undefined}
                  className={cn(
                    "inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-[0.8125rem] font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10",
                    filter === f.key && "bg-muted font-semibold text-foreground",
                  )}
                >
                  {f.label}
                  <span className="font-medium text-subtle-foreground tabular-nums">
                    {counts[f.key]}
                  </span>
                </Link>
              ))}
            </nav>
            <search className="w-full sm:ml-auto sm:w-[220px]">
              <form action="/dashboard/forms" className="relative">
                {filter !== "all" ? <input type="hidden" name="status" value={filter} /> : null}
                <label htmlFor="form-filter" className="sr-only">
                  Filter forms
                </label>
                <SearchIcon
                  aria-hidden
                  className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-subtle-foreground"
                />
                <input
                  id="form-filter"
                  name="q"
                  type="search"
                  defaultValue={q}
                  placeholder="Filter forms"
                  className="h-9 w-full rounded-lg border border-input bg-card pr-2.5 pl-8 text-[0.8125rem] outline-none placeholder:text-subtle-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-muted pointer-coarse:h-11"
                />
              </form>
            </search>
          </div>

          <div className="overflow-hidden rounded-xl border border-border bg-card">
            {shown.length === 0 ? (
              <p className="px-[18px] py-8 text-center text-sm text-muted-foreground">
                No forms match.
              </p>
            ) : (
              <Table aria-label="Forms">
                <TableHeader className="max-md:hidden">
                  <TableRow className="border-divider bg-background hover:bg-background">
                    <TableHead className="h-auto px-[18px] py-2.5 font-medium text-xs text-subtle-foreground">
                      Form
                    </TableHead>
                    <TableHead className="h-auto px-[18px] py-2.5 font-medium text-xs text-subtle-foreground">
                      Status
                    </TableHead>
                    <TableHead className="h-auto px-[18px] py-2.5 font-medium text-xs text-subtle-foreground">
                      Responses
                    </TableHead>
                    <TableHead className="h-auto px-[18px] py-2.5 font-medium text-xs text-subtle-foreground">
                      Last response
                    </TableHead>
                    <TableHead className="h-auto px-[18px] py-2.5 font-medium text-xs text-subtle-foreground">
                      Link
                    </TableHead>
                    <TableHead className="h-auto w-11 px-[18px] py-2.5 text-xs text-subtle-foreground">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((f) => {
                    const live = f.status === "published";
                    const s = stats.get(f.id);
                    const responses = s?.responses ?? 0;
                    const last = s?.lastAt ? timeAgo(s.lastAt, now) : "—";
                    const url = live ? formUrl(site, f.projectSlug, f.slug) : null;
                    return (
                      <TableRow
                        key={f.id}
                        className="border-divider hover:bg-background max-md:grid max-md:grid-cols-[1fr_auto] max-md:px-4 max-md:py-3"
                      >
                        <TableCell className="whitespace-normal px-[18px] py-3.5 max-md:p-0">
                          <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
                            <Link
                              href={`/dashboard/forms/${f.id}`}
                              className="min-w-0 truncate font-semibold underline-offset-4 hover:underline"
                            >
                              {f.name}
                            </Link>
                            {f.kind === "waitlist" ? <Badge variant="tool">Waitlist</Badge> : null}
                            <span className="md:hidden">
                              <StatusDot live={live} />
                            </span>
                          </span>
                          <span className="mt-1 block text-[0.8125rem] text-subtle-foreground md:hidden">
                            {number.format(responses)} {responses === 1 ? "response" : "responses"}{" "}
                            · {last}
                          </span>
                        </TableCell>
                        <TableCell className="whitespace-normal px-[18px] py-3.5 max-md:hidden">
                          <StatusDot live={live} />
                        </TableCell>
                        <TableCell className="whitespace-normal px-[18px] py-3.5 font-semibold tabular-nums max-md:hidden">
                          <Link
                            href={`/dashboard/forms/${f.id}/responses`}
                            className="underline-offset-4 hover:underline"
                          >
                            {number.format(responses)}
                            <span className="sr-only"> responses to {f.name}</span>
                          </Link>
                        </TableCell>
                        <TableCell className="whitespace-normal px-[18px] py-3.5 text-muted-foreground max-md:hidden">
                          {last}
                        </TableCell>
                        <TableCell className="whitespace-normal px-[18px] py-3.5 max-md:hidden">
                          {url ? (
                            <span className="flex items-center gap-0.5">
                              <span className="font-mono text-[0.8125rem] text-muted-foreground">
                                /{f.slug}
                              </span>
                              <CopyButton value={url} label={`Copy link to ${f.name}`} />
                            </span>
                          ) : (
                            <span className="text-subtle-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-normal px-[18px] py-3.5 max-md:row-span-2 max-md:p-0">
                          <FormRowActions id={f.id} name={f.name} url={url} />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </div>
        </>
      )}
    </div>
  );
}
