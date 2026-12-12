import { PLANS, pagesHost } from "@papertwig/core";
import { listForms } from "@papertwig/db/form";
import { listProjects } from "@papertwig/db/project";
import { EmptyState } from "@papertwig/ui/components/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@papertwig/ui/components/table";
import { ExternalLinkIcon } from "lucide-react";
import type { Metadata } from "next";
import { pagesSite, withWorkspace } from "@/lib/server.ts";
import { CopyButton } from "../../copy-button";
import { ToolTile } from "../../tool-tile";
import { ProjectActions } from "./project-actions";
import { ProjectsHeader } from "./projects-header";

export const metadata: Metadata = { title: "Projects" };
export const dynamic = "force-dynamic";

const created = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const { projects, forms, plan } = await withWorkspace(async ({ db, workspace }) => ({
    projects: await listProjects(workspace.id, db),
    forms: await listForms(workspace.id, db),
    plan: PLANS[workspace.plan],
  }));
  const limit = plan.limits.projects;
  const site = pagesSite();
  const formsIn = (projectId: string) => forms.filter((f) => f.projectId === projectId).length;

  return (
    <>
      <ProjectsHeader
        note={`${projects.length} of ${limit}`}
        suffix={site.hostSuffix}
        planLine={`${plan.name} plan includes ${limit} ${limit === 1 ? "project" : "projects"}.`}
        startOpen={projects.length === 0 || params.new === "1"}
      />

      {projects.length === 0 ? (
        <EmptyState
          title="No projects yet"
          description="A project's address is where its pages live."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <Table aria-label="Projects">
            <TableHeader className="max-md:hidden">
              <TableRow className="border-divider bg-background hover:bg-background">
                <TableHead className="h-auto px-[18px] py-2.5 font-medium text-xs text-subtle-foreground">
                  Name
                </TableHead>
                <TableHead className="h-auto px-[18px] py-2.5 font-medium text-xs text-subtle-foreground">
                  Address
                </TableHead>
                <TableHead className="h-auto px-[18px] py-2.5 font-medium text-xs text-subtle-foreground">
                  Contents
                </TableHead>
                <TableHead className="h-auto px-[18px] py-2.5 font-medium text-xs text-subtle-foreground">
                  Created
                </TableHead>
                <TableHead className="h-auto w-11 px-[18px] py-2.5 text-xs text-subtle-foreground">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {projects.map((p) => {
                const host = pagesHost(site, p.slug);
                const url = `${site.protocol}//${host}`;
                const n = formsIn(p.id);
                return (
                  <TableRow
                    key={p.id}
                    className="border-divider hover:bg-background max-md:grid max-md:grid-cols-[1fr_auto] max-md:gap-y-1.5 max-md:px-4 max-md:py-3"
                  >
                    <TableCell className="whitespace-normal px-[18px] py-3.5 font-semibold max-md:p-0">
                      {p.name}
                    </TableCell>
                    <TableCell className="whitespace-normal px-[18px] py-3.5 max-md:col-start-1 max-md:row-start-2 max-md:min-w-0 max-md:p-0">
                      <span className="flex min-w-0 items-center gap-1">
                        <span className="truncate font-mono text-[0.8125rem]">{host}</span>
                        <CopyButton value={url} label={`Copy address of ${p.name}`} />
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Open ${host} in a new tab`}
                          className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-11"
                        >
                          <ExternalLinkIcon aria-hidden className="size-3.5" />
                        </a>
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-normal px-[18px] py-3.5 max-md:col-start-1 max-md:p-0">
                      <span className="inline-flex h-6 items-center gap-1.5 rounded-md bg-sidebar pr-2 pl-1 text-xs font-medium text-foreground/80">
                        <ToolTile tool="forms" className="size-4 rounded" />
                        {n === 1 ? "1 form" : `${n} forms`}
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-normal px-[18px] py-3.5 text-muted-foreground max-md:hidden">
                      {created.format(p.createdAt)}
                    </TableCell>
                    <TableCell className="whitespace-normal px-[18px] py-3.5 max-md:col-start-2 max-md:row-start-1 max-md:p-0">
                      <ProjectActions id={p.id} name={p.name} host={host} />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
