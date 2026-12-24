import { canManageWorkspace, isLocked, PLANS, pagesHost } from "@papertwig/core";
import { countFigure, lastDays } from "@papertwig/core/overview";
import { listDomains } from "@papertwig/db/custom-domain";
import { listForms } from "@papertwig/db/form";
import { workspaceResponseDays, workspaceWaiting } from "@papertwig/db/overview";
import { accountProjectCount, listProjects } from "@papertwig/db/project";
import { PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { pagesSite, withWorkspace } from "@/lib/server.ts";
import { NEW_PROJECT_LINK, PROJECTS_HREF } from "../../../nav";
import { PageFrame } from "../../../page-frame";
import { UpgradeButton } from "../../../upgrade-button";
import { NewProject } from "../new-project";
import { CARD_DAYS, ProjectCard } from "../project-card";

export const metadata: Metadata = { title: "Projects" };
export const dynamic = "force-dynamic";

// Projects: a card per project with its last 30 days of responses and what waits, then
// "New project" while the plan has room, or a note at the limit with Upgrade. With no project yet, the page is the new card alone.
// Projects past the plan's limit (after a downgrade) are marked Locked: the plan's projects
// are the account's, so each counts the older ones in all of the owner's workspaces
// (DECISIONS 2026-12-16, Phase 6b slice 1).
export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const now = new Date();
  const from = lastDays(now, CARD_DAYS * 2)[0] ?? "";
  const { projects, used, forms, domains, responses, waiting, plan, owner } = await withWorkspace(
    async ({ db, workspace }) => ({
      projects: await listProjects(workspace.id, db),
      used: await accountProjectCount(workspace.id, db),
      forms: await listForms(workspace.id, db),
      domains: await listDomains(workspace.id, db),
      responses: await workspaceResponseDays(workspace.id, db, from),
      waiting: await workspaceWaiting(workspace.id, db),
      plan: PLANS[workspace.plan],
      owner: canManageWorkspace(workspace.role),
    }),
  );
  const limit = plan.limits.projects;
  const site = pagesSite();

  if (projects.length === 0) {
    return (
      <PageFrame>
        <div className="mx-auto mt-8 grid w-full max-w-[380px] gap-5">
          <h2 className="font-display text-[1.75rem] leading-[1.1] font-[750] tracking-[-0.03em]">
            Create your first project
          </h2>
          <NewProject suffix={site.hostSuffix} closeHref={null} />
        </div>
      </PageFrame>
    );
  }

  const room = used < limit;
  const opens = room && params.new === "1";
  const noun = (n: number) => (n === 1 ? "project" : "projects");
  return (
    <PageFrame
      actions={
        <span className="text-[0.8125rem] text-muted-foreground tabular-nums">
          {used} of {limit} {noun(limit)} on {plan.name}
        </span>
      }
    >
      <div className="@container grid gap-6">
        <ul aria-label="Projects" className="grid gap-4 @xl:grid-cols-2 @4xl:grid-cols-3">
          {projects.map((p) => {
            const domain = domains.find((d) => d.projectId === p.id && d.status === "active");
            const host = pagesHost(site, p.slug);
            const mine = forms.filter((f) => f.projectId === p.id);
            const drafts = mine.filter((f) => f.status !== "published").length;
            return (
              <ProjectCard
                key={p.id}
                id={p.id}
                name={p.name}
                slug={p.slug}
                host={host}
                address={
                  domain
                    ? { label: domain.hostname, url: `https://${domain.hostname}` }
                    : { label: host, url: `${site.protocol}//${host}` }
                }
                responses={countFigure(
                  now,
                  CARD_DAYS,
                  responses.filter((r) => r.projectId === p.id),
                )}
                waiting={(waiting.get(p.id) ?? 0) + drafts}
                empty={mine.length === 0}
                locked={isLocked(p.older, limit)}
                canDelete={owner}
                faded={opens}
              />
            );
          })}
          <li>
            {opens ? (
              <NewProject suffix={site.hostSuffix} closeHref={PROJECTS_HREF} />
            ) : room ? (
              <Link
                id={NEW_PROJECT_LINK}
                href={`${PROJECTS_HREF}?new=1`}
                scroll={false}
                className="flex h-full min-h-44 w-full flex-col items-center justify-center gap-2 rounded-sm border border-border text-sm font-semibold outline-none transition-colors hover:bg-card focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              >
                <PlusIcon aria-hidden className="size-4" />
                New project
              </Link>
            ) : (
              <div className="flex h-full min-h-44 flex-col items-center justify-center gap-1 rounded-sm border border-border p-6 text-center">
                <p className="text-sm font-semibold">Need another project?</p>
                <p className="text-[0.8125rem] text-muted-foreground">
                  {plan.name} includes {limit}.
                </p>
                <UpgradeButton owner={owner} className="mt-2" />
              </div>
            )}
          </li>
        </ul>
      </div>
    </PageFrame>
  );
}
