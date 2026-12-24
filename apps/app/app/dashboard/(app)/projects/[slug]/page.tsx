import { canManageWorkspace, isLocked, PLANS, pagesHost } from "@papertwig/core";
import { ANALYTICS_RANGES, analyticsRange } from "@papertwig/core/form-events";
import { lastDays, type Overview, projectOverview } from "@papertwig/core/overview";
import { ideaCounts } from "@papertwig/db/feedback";
import { listForms } from "@papertwig/db/form";
import {
  latestActivity,
  pendingTestimonials,
  projectIdeaDays,
  projectResponseDays,
  projectTestimonialDays,
  projectVisitDays,
  projectVisited,
} from "@papertwig/db/overview";
import { listProjects } from "@papertwig/db/project";
import { Alert, AlertDescription } from "@papertwig/ui/components/alert";
import { Button, buttonVariants } from "@papertwig/ui/components/button";
import { cn } from "@papertwig/ui/lib/utils";
import { ArrowUpRightIcon, ListOrderedIcon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { pagesSite } from "@/lib/server.ts";
import { projectHref } from "../../../nav";
import { PageFrame } from "../../../page-frame";
import { withProject } from "../../../project-context";
import { UpgradeButton } from "../../../upgrade-button";
import { NewFormDialog } from "../../forms/new-form-dialog";
import { type NumbersFigure, OverviewNumbers } from "./overview-numbers";
import { FirstSteps, FormsPanel, LatestPanel, type Waiting, WaitingPanel } from "./overview-panels";

export const metadata: Metadata = { title: "Overview" };
export const dynamic = "force-dynamic";

const number = new Intl.NumberFormat("en-GB");

// The top bar's actions: plain words, no boxes (owner's pick, Phase 10).
const quiet = "px-2.5 font-medium text-muted-foreground hover:text-foreground";

const LATEST = 6;

// A project's home (Phase 10; owner's pick, 2026-12-24): what came in over the last 7, 30 or
// 90 days beside the days before, its forms compared, what waits for the owner, and the
// newest from every tool. Before the first visit it shows the first steps instead.
export default async function ProjectOverview({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const days = analyticsRange((await searchParams).days);
  const now = new Date();
  const from = lastDays(now, days * 2)[0] ?? "";
  const data = await withProject(slug, async ({ db, workspace, project }) => {
    const ws = workspace.id;
    const [projects, forms, responses, visits, ideas, testimonials, latest, visited] =
      await Promise.all([
        listProjects(ws, db),
        listForms(ws, db),
        projectResponseDays(ws, db, project.id, from),
        projectVisitDays(ws, db, project.id, from),
        projectIdeaDays(ws, db, project.id, from),
        projectTestimonialDays(ws, db, project.id, from),
        latestActivity(ws, db, project.id, LATEST),
        projectVisited(ws, db, project.id),
      ]);
    const [ideasByStatus, toApprove] = await Promise.all([
      ideaCounts(ws, db, project.id),
      pendingTestimonials(ws, db, project.id),
    ]);
    // The account's older projects (the pages Worker's rule).
    const limit = PLANS[workspace.plan].limits.projects;
    const older = projects.find((p) => p.id === project.id)?.older ?? 0;
    const mine = forms.filter((f) => f.projectId === project.id);
    return {
      project,
      limit,
      planName: PLANS[workspace.plan].name,
      owner: canManageWorkspace(workspace.role),
      locked: isLocked(older, limit),
      forms: mine,
      latest,
      started: visited || latest.length > 0 || ideasByStatus.pending > 0 || toApprove > 0,
      waiting: {
        ideas: ideasByStatus.pending,
        testimonials: toApprove,
        drafts: mine.filter((f) => f.status !== "published").length,
      },
      overview: projectOverview({
        now,
        days,
        forms: mine.map((f) => ({
          id: f.id,
          name: f.name,
          waitlist: f.kind === "waitlist",
          live: f.status === "published",
        })),
        responses,
        visits,
        ideas,
        testimonials,
      }),
    };
  });
  const { project, forms } = data;
  const site = pagesSite();
  const host = pagesHost(site, project.slug);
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
      {data.started ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h2 className="text-[0.9375rem] font-semibold">How it’s going</h2>
            <nav
              aria-label="Period"
              className="flex overflow-hidden rounded-sm border border-border bg-card"
            >
              {ANALYTICS_RANGES.map((r) => (
                <Link
                  key={r}
                  href={`${projectHref(project.slug)}${r === 30 ? "" : `?days=${r}`}`}
                  scroll={false}
                  aria-current={r === days ? "page" : undefined}
                  className="flex h-8 items-center border-l border-border px-3 text-[0.8125rem] text-muted-foreground outline-none first:border-l-0 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-[current=page]:bg-muted aria-[current=page]:font-medium aria-[current=page]:text-foreground pointer-coarse:h-11"
                >
                  {r} days
                </Link>
              ))}
            </nav>
          </div>
          <OverviewNumbers
            dates={data.overview.dates}
            figures={figuresOf(data.overview, data.waiting)}
            initial="Responses"
          />
          <div className="grid items-start gap-6 lg:grid-cols-[1.45fr_1fr]">
            <FormsPanel slug={project.slug} rows={data.overview.rows} all={forms.length} />
            <WaitingPanel slug={project.slug} waiting={data.waiting} />
          </div>
          <LatestPanel slug={project.slug} items={data.latest} now={now} />
        </>
      ) : (
        <FirstSteps
          slug={project.slug}
          forms={forms.map((f) => ({ id: f.id, live: f.status === "published" }))}
        />
      )}
    </PageFrame>
  );
}

/**
 * The figures in order. "Responses" is every response, as the sidebar's meter counts them;
 * forms and the waitlist are its two parts.
 */
function figuresOf(o: Overview, waiting: Waiting): NumbersFigure[] {
  const toApprove = (n: number) => (n === 0 ? "none to approve" : `${number.format(n)} to approve`);
  return [
    { ...o.visits, label: "Visits", note: "to your forms" },
    {
      ...o.responses,
      label: "Responses",
      note: `${number.format(o.forms.now ?? 0)} forms · ${number.format(o.waitlist.now ?? 0)} waitlist`,
      parts: [
        { ...o.forms, name: "Forms", tone: "main" },
        { ...o.waitlist, name: "Waitlist", tone: "second" },
      ],
    },
    {
      ...o.completion,
      label: "Completion rate",
      note: "of forms people started",
      percent: true,
    },
    { ...o.ideas, label: "Ideas", note: toApprove(waiting.ideas) },
    { ...o.testimonials, label: "Testimonials", note: toApprove(waiting.testimonials) },
  ];
}
