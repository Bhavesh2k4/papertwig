import { pagesHost } from "@papertwig/core";
import { PageHeader } from "@papertwig/ui/components/page-header";
import type { Metadata } from "next";
import { pagesSite } from "@/lib/server.ts";
import { CopyButton } from "../../../../copy-button";
import { withProject } from "../../../../project-context";
import { Group, Row } from "../../../settings/rows";
import { DeleteProject, ProjectName } from "../../project-actions";

export const metadata: Metadata = { title: "Project settings" };
export const dynamic = "force-dynamic";

// A project's own settings: its name, its address (fixed) and deleting it.
export default async function ProjectSettings({ params }: { params: Promise<{ slug: string }> }) {
  const project = await withProject((await params).slug, async ({ project }) => project);
  const site = pagesSite();
  const host = pagesHost(site, project.slug);
  return (
    <div className="grid gap-6">
      <PageHeader title="Project settings" />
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
      <Group label="Danger zone" danger>
        <Row
          title="Delete project"
          description={`Deletes ${project.name} and its forms. This can’t be undone.`}
        >
          <DeleteProject id={project.id} name={project.name} host={host} />
        </Row>
      </Group>
    </div>
  );
}
