import { PLANS, pagesHost } from "@papertwig/core";
import { listProjects } from "@papertwig/db/project";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@papertwig/ui/components/card";
import { EmptyState } from "@papertwig/ui/components/empty-state";
import { PageHeader } from "@papertwig/ui/components/page-header";
import type { Metadata } from "next";
import { pagesSite, withWorkspace } from "@/lib/server.ts";
import { CreateProjectForm } from "./create-project-form";
import { ProjectActions } from "./project-actions";

export const metadata: Metadata = { title: "Projects" };
export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
  const { projects, plan } = await withWorkspace(async ({ db, workspace }) => ({
    projects: await listProjects(workspace.id, db),
    plan: PLANS[workspace.plan],
  }));
  const limit = plan.limits.projects;
  const site = pagesSite();

  return (
    <>
      <PageHeader
        title="Projects"
        description="A project holds your forms, boards and walls, under its own address."
      />

      <Card variant="flat">
        <CardHeader>
          <CardTitle>
            <h2>New project</h2>
          </CardTitle>
          <CardDescription>
            {projects.length} of {limit} {limit === 1 ? "project" : "projects"} on the {plan.name}{" "}
            plan.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CreateProjectForm exampleHost={pagesHost(site, "your-address")} />
        </CardContent>
      </Card>

      {projects.length === 0 ? (
        <EmptyState
          title="No projects yet"
          description="Create your first project above. Its address is where your pages will live."
        />
      ) : (
        <Card variant="flat">
          <CardHeader>
            <CardTitle>
              <h2>Your projects</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="grid divide-y" aria-label="Projects">
              {projects.map((p) => (
                <li
                  key={p.id}
                  className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="grid min-w-0 gap-0.5">
                    <span className="truncate font-semibold">{p.name}</span>
                    <span className="truncate text-sm text-muted-foreground">
                      {pagesHost(site, p.slug)}
                    </span>
                  </div>
                  <ProjectActions id={p.id} name={p.name} host={pagesHost(site, p.slug)} />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </>
  );
}
