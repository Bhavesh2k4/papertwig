import { isLocked, PLANS, pagesHost } from "@papertwig/core";
import { listDomains, workspaceDomainLimits } from "@papertwig/db/custom-domain";
import { listProjects } from "@papertwig/db/project";
import type { Metadata } from "next";
import { customDomainTarget, pagesSite, sellsExtraDomains } from "@/lib/server.ts";
import { CopyButton } from "../../../../copy-button";
import { PageFrame } from "../../../../page-frame";
import { withProject } from "../../../../project-context";
import { Group, Row } from "../../../settings/rows";
import { DeleteProject, ProjectName } from "../../project-actions";
import { CustomDomainGroup } from "./custom-domain";

export const metadata: Metadata = { title: "Project settings" };
export const dynamic = "force-dynamic";

// A project's own settings: its name, its address (fixed), its custom domain and deleting it.
export default async function ProjectSettings({ params }: { params: Promise<{ slug: string }> }) {
  const { project, domains, projects, limits, planName, extraDomainPrice } = await withProject(
    (await params).slug,
    async ({ db, workspace, project }) => ({
      project,
      domains: await listDomains(workspace.id, db),
      projects: await listProjects(workspace.id, db),
      limits: await workspaceDomainLimits(workspace.id, db),
      planName: PLANS[workspace.plan].name,
      extraDomainPrice: PLANS[workspace.plan].extraDomainPrice,
    }),
  );
  const domain = domains.find((d) => d.projectId === project.id) ?? null;
  // Oldest first, so the index is the count of older projects (core isLocked).
  const older = projects.findIndex((p) => p.id === project.id);
  const site = pagesSite();
  const host = pagesHost(site, project.slug);
  return (
    <PageFrame>
      <Group label="Project">
        <ProjectName id={project.id} name={project.name} />
        <Row title="Address" description="Where its pages live. It can’t be changed.">
          <span className="flex min-w-0 items-center gap-0.5">
            <span className="min-w-0 font-mono text-[0.8125rem] break-all text-muted-foreground">
              {host}
            </span>
            <CopyButton
              value={`${site.protocol}//${host}`}
              label={`Copy address of ${project.name}`}
            />
          </span>
        </Row>
      </Group>
      <CustomDomainGroup
        projectId={project.id}
        domain={domain}
        slots={{
          allowance: limits.allowance,
          connected: domains.filter((d) => d.status !== "paused").length,
          planName,
          projectLocked: isLocked(older, limits.projects),
          sellsExtras: extraDomainPrice !== null && sellsExtraDomains(),
          target: customDomainTarget(),
        }}
        now={new Date()}
      />
      <Group label="Danger zone" danger>
        <Row
          title="Delete project"
          description={`Deletes ${project.name} and its forms. This can’t be undone.`}
        >
          <DeleteProject id={project.id} name={project.name} host={host} />
        </Row>
      </Group>
    </PageFrame>
  );
}
