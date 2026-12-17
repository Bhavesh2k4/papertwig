import { canManageWorkspace, isLocked, PLANS, pagesHost } from "@papertwig/core";
import { listDomains } from "@papertwig/db/custom-domain";
import { listForms } from "@papertwig/db/form";
import { accountProjectCount, listProjects } from "@papertwig/db/project";
import { Badge } from "@papertwig/ui/components/badge";
import { ExternalLinkIcon } from "lucide-react";
import type { Metadata } from "next";
import { pagesSite, withWorkspace } from "@/lib/server.ts";
import { CopyButton } from "../../../copy-button";
import { projectHref } from "../../../nav";
import { PageFrame } from "../../../page-frame";
import { UpgradeButton } from "../../../upgrade-button";
import { CreateProjectForm } from "../create-project-form";
import { NewProject } from "../new-project";
import { ProjectActions } from "../project-actions";
import { SitePreview } from "../site-preview";

export const metadata: Metadata = { title: "Projects" };
export const dynamic = "force-dynamic";

const created = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

const iconLink =
  "inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11";

// Projects: a card per project with a small preview of its address, then "New project"
// while the plan has room, or a note at the limit with Upgrade (a placeholder until
// billing). With no project yet, the page is the create form with a live preview.
// Projects past the plan's limit (after a downgrade) are marked Locked: the plan's projects
// are the account's, so each counts the older ones in all of the owner's workspaces
// (DECISIONS 2026-12-16, Phase 6b slice 1).
export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const { projects, used, forms, domains, plan, owner } = await withWorkspace(
    async ({ db, workspace }) => ({
      projects: await listProjects(workspace.id, db),
      used: await accountProjectCount(workspace.id, db),
      forms: await listForms(workspace.id, db),
      domains: await listDomains(workspace.id, db),
      plan: PLANS[workspace.plan],
      owner: canManageWorkspace(workspace.role),
    }),
  );
  const limit = plan.limits.projects;
  const site = pagesSite();

  if (projects.length === 0) {
    return (
      <PageFrame>
        <div className="w-full rounded-xl border border-border bg-card p-2.5 shadow-auth-card md:mt-4">
          <CreateProjectForm
            suffix={site.hostSuffix}
            title={
              <h2 className="font-display text-[1.75rem] leading-[1.1] font-extrabold tracking-[-0.03em] md:text-3xl">
                Create your first project
              </h2>
            }
          />
        </div>
      </PageFrame>
    );
  }

  const count = (projectId: string) => forms.filter((f) => f.projectId === projectId).length;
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
            const locked = isLocked(p.older, limit);
            const domain = domains.find((d) => d.projectId === p.id && d.status === "active");
            const host = pagesHost(site, p.slug);
            const url = `${site.protocol}//${host}`;
            const n = count(p.id);
            return (
              <li
                key={p.id}
                className="group/card rounded-xl border border-border bg-card p-2 transition-[translate,box-shadow] duration-300 hover:-translate-y-0.5 hover:shadow-auth-card motion-reduce:transition-none motion-reduce:hover:translate-y-0"
              >
                <SitePreview
                  size="sm"
                  name={p.name}
                  slug={p.slug}
                  suffix={site.hostSuffix}
                  className="h-40"
                  href={projectHref(p.slug)}
                  actions={
                    <>
                      <CopyButton value={url} label={`Copy address of ${p.name}`} />
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open ${host} in a new tab`}
                        className={iconLink}
                      >
                        <ExternalLinkIcon aria-hidden className="size-3.5" />
                      </a>
                    </>
                  }
                />
                <div className="flex items-center justify-between gap-2 pt-2 pr-0.5 pl-2">
                  <p className="flex min-w-0 items-center gap-2 text-[0.8125rem] text-muted-foreground tabular-nums">
                    {locked ? <Badge variant="secondary">Locked</Badge> : null}
                    <span className="truncate">
                      {domain ? `${domain.hostname} · ` : null}
                      {n === 1 ? "1 form" : `${n} forms`} · Created {created.format(p.createdAt)}
                    </span>
                  </p>
                  <ProjectActions id={p.id} name={p.name} host={host} canDelete={owner} />
                </div>
              </li>
            );
          })}
          <li>
            {used < limit ? (
              <NewProject suffix={site.hostSuffix} startOpen={params.new === "1"} />
            ) : (
              <div className="flex h-full min-h-28 flex-col items-center justify-center gap-1 rounded-xl border border-border bg-sidebar p-6 text-center @xl:min-h-52">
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
