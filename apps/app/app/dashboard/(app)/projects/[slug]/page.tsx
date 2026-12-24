import { canManageWorkspace, isLocked, PLANS, pagesHost } from "@papertwig/core";
import { parseHomeRange, rangeStart, timeAgo } from "@papertwig/core/dashboard";
import { countResponsesSince, formResponseStats, latestResponses } from "@papertwig/db/activity";
import { extraResponses } from "@papertwig/db/extra-responses";
import { listForms } from "@papertwig/db/form";
import { listProjects } from "@papertwig/db/project";
import { Alert, AlertDescription } from "@papertwig/ui/components/alert";
import { Button, buttonVariants } from "@papertwig/ui/components/button";
import { cn } from "@papertwig/ui/lib/utils";
import { ArrowUpRightIcon, ListOrderedIcon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { pagesSite } from "@/lib/server.ts";
import { projectHref, projectPages } from "../../../nav";
import { PageFrame } from "../../../page-frame";
import { withProject } from "../../../project-context";
import { RangeSelect } from "../../../range-select";
import { ToolTile } from "../../../tool-tile";
import { UpgradeButton } from "../../../upgrade-button";
import { NewFormDialog } from "../../forms/new-form-dialog";

export const metadata: Metadata = { title: "Overview" };
export const dynamic = "force-dynamic";

const number = new Intl.NumberFormat("en-GB");

// The top bar's actions: plain words, no boxes (owner's pick, Phase 10).
const quiet = "px-2.5 font-medium text-muted-foreground hover:text-foreground";

const card = "rounded-xl border border-border bg-card";

// A project's home: its address, what came in over a chosen range, its newest responses
// and its tools. Only this project's forms count.
export default async function ProjectOverview({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const range = parseHomeRange((await searchParams).range);
  const now = new Date();
  const data = await withProject(slug, async ({ db, workspace, project }) => {
    const [projects, forms, stats, latest, responses, held] = await Promise.all([
      listProjects(workspace.id, db),
      listForms(workspace.id, db),
      formResponseStats(workspace.id, db),
      latestResponses(workspace.id, db, 6, project.id),
      countResponsesSince(workspace.id, db, rangeStart(range, now), project.id),
      extraResponses(db, workspace.id, workspace.plan),
    ]);
    // The account's older projects (the pages Worker's rule).
    const limit = PLANS[workspace.plan].limits.projects;
    const older = projects.find((p) => p.id === project.id)?.older ?? 0;
    return {
      project,
      limit,
      planName: PLANS[workspace.plan].name,
      owner: canManageWorkspace(workspace.role),
      locked: isLocked(older, limit),
      forms: forms.filter((f) => f.projectId === project.id),
      stats,
      latest,
      responses,
      stopped: held.stopped,
    };
  });
  const { project, forms } = data;
  const site = pagesSite();
  const host = pagesHost(site, project.slug);
  const live = forms.filter((f) => f.status === "published").length;
  // Busiest form over all time; the range applies to the count above it.
  const busiest = forms
    .map((f) => ({ id: f.id, name: f.name, n: data.stats.get(f.id)?.responses ?? 0 }))
    .sort((a, b) => b.n - a.n)[0];
  // One waitlist per project (the database refuses a second).
  const waitlist = forms.find((f) => f.kind === "waitlist");

  return (
    <PageFrame
      actions={
        <div className="flex items-center gap-1">
          {/* The host shows a placeholder until a project can have a site (Phase 11). */}
          <a
            href={`${site.protocol}//${host}`}
            target="_blank"
            rel="noreferrer"
            className={cn(buttonVariants({ variant: "ghost" }), quiet)}
          >
            <span className="max-sm:sr-only">View site</span>
            <span className="sr-only"> (opens in a new tab)</span>
            <ArrowUpRightIcon aria-hidden />
          </a>
          {waitlist ? (
            <Link
              // A draft opens in the builder, a live one on its signups; both are tabs there.
              href={`/dashboard/forms/${waitlist.id}${waitlist.status === "published" ? "/waitlist" : ""}`}
              className={cn(buttonVariants({ variant: "ghost" }), quiet)}
            >
              <ListOrderedIcon aria-hidden />
              <span className="max-sm:sr-only">Waitlist</span>
            </Link>
          ) : (
            <NewFormDialog
              project={{ id: project.id, name: project.name }}
              host={host}
              taken={forms.map((f) => f.slug)}
              template="waitlist"
              trigger={
                <Button variant="ghost" className={quiet}>
                  <PlusIcon aria-hidden />
                  <span className="max-sm:sr-only">New waitlist</span>
                </Button>
              }
            />
          )}
        </div>
      }
    >
      {data.locked ? (
        <Alert role="status">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>
              This project is locked: {data.planName} includes {data.limit}{" "}
              {data.limit === 1 ? "project" : "projects"}, so its forms don’t take responses.
              Everything here stays; upgrade, or delete an older project, to unlock it.
            </span>
            <UpgradeButton owner={data.owner} />
          </AlertDescription>
        </Alert>
      ) : null}
      <section aria-label="This project in numbers" className="grid gap-4 sm:grid-cols-3">
        <div className={`${card} grid content-start gap-2 p-[18px]`}>
          <p className="text-[0.8125rem] text-muted-foreground">
            Responses <RangeSelect value={range} />
          </p>
          <p className="font-display text-3xl leading-none font-extrabold tracking-[-0.03em] tabular-nums">
            {number.format(data.responses)}
          </p>
        </div>
        <Link
          href={projectHref(project.slug, "/forms")}
          className={`${card} grid content-start gap-2 p-[18px] transition-colors outline-none hover:border-foreground focus-visible:ring-2 focus-visible:ring-ring`}
        >
          <span className="text-[0.8125rem] text-muted-foreground">Forms</span>
          <span className="font-display text-3xl leading-none font-extrabold tracking-[-0.03em] tabular-nums">
            {number.format(forms.length)}
          </span>
          <span className="text-xs text-subtle-foreground">
            {number.format(live)} {data.stopped ? "closed" : "live"} ·{" "}
            {number.format(forms.length - live)} {forms.length - live === 1 ? "draft" : "drafts"}
          </span>
        </Link>
        <div className={`${card} grid min-w-0 content-start gap-2 p-[18px]`}>
          <span className="text-[0.8125rem] text-muted-foreground">Busiest form</span>
          {busiest && busiest.n > 0 ? (
            <>
              <Link
                href={`/dashboard/forms/${busiest.id}/responses`}
                className="truncate text-base font-semibold underline-offset-4 hover:underline"
              >
                {busiest.name}
              </Link>
              <span className="text-xs text-subtle-foreground">
                {number.format(busiest.n)} {busiest.n === 1 ? "response" : "responses"} in all
              </span>
            </>
          ) : (
            <span className="text-sm text-muted-foreground">
              {forms.length === 0 ? "No forms yet" : "No responses yet"}
            </span>
          )}
        </div>
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-[1.7fr_1fr]">
        <section aria-labelledby="latest" className={`${card} overflow-hidden`}>
          <h2 id="latest" className="px-[18px] py-3.5 text-sm font-semibold">
            Latest activity
          </h2>
          {data.latest.length === 0 ? (
            <p className="border-t border-divider px-[18px] py-6 text-sm text-muted-foreground">
              Nothing yet. New responses show up here.
            </p>
          ) : (
            <ul>
              {data.latest.map((r) => (
                <li
                  key={r.id}
                  className="flex items-center gap-3 border-t border-divider px-[18px] py-3"
                >
                  <ToolTile tool="forms" size="md" />
                  <span className="min-w-0 truncate text-sm">
                    <b className="font-semibold">{r.email ?? "Someone"}</b> answered{" "}
                    <Link
                      href={`/dashboard/forms/${r.formId}/responses/${r.id}`}
                      className="text-muted-foreground underline-offset-4 hover:underline"
                    >
                      {r.formName}
                    </Link>
                  </span>
                  <span className="ml-auto shrink-0 text-xs text-subtle-foreground">
                    {timeAgo(r.createdAt, now)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="tools" className={`${card} overflow-hidden`}>
          <h2 id="tools" className="px-[18px] py-3.5 text-sm font-semibold">
            Tools
          </h2>
          <ul>
            {projectPages.flatMap((page) =>
              page.tool ? (
                <li key={page.path}>
                  <Link
                    href={projectHref(project.slug, page.path)}
                    className="flex items-center gap-3 border-t border-divider px-[18px] py-3 transition-colors outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                  >
                    <ToolTile tool={page.tool} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">{page.title}</span>
                      <span className="block truncate text-xs text-subtle-foreground">
                        {page.tool === "forms"
                          ? `${number.format(forms.length)} ${forms.length === 1 ? "form" : "forms"}`
                          : "Coming soon"}
                      </span>
                    </span>
                  </Link>
                </li>
              ) : (
                []
              ),
            )}
          </ul>
        </section>
      </div>
    </PageFrame>
  );
}
