import { pagesHost } from "@papertwig/core";
import { listForms } from "@papertwig/db/form";
import { listProjects } from "@papertwig/db/project";
import { Badge } from "@papertwig/ui/components/badge";
import { buttonVariants } from "@papertwig/ui/components/button";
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
import Link from "next/link";
import { pagesSite, withWorkspace } from "@/lib/server.ts";
import { toolItems } from "../nav";
import { CreateForm } from "./create-form";
import { FormRowActions } from "./form-row-actions";

export const metadata: Metadata = { title: "Magpie Forms" };
export const dynamic = "force-dynamic";

const updated = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export default async function FormsPage() {
  const { forms, projects } = await withWorkspace(async ({ db, workspace }) => ({
    forms: await listForms(workspace.id, db),
    projects: await listProjects(workspace.id, db),
  }));
  const item = toolItems.find((t) => t.tool === "forms");
  const site = pagesSite();

  return (
    <div data-tool="forms" className="grid gap-8">
      <PageHeader title={item?.label} description={item?.description} />

      {projects.length === 0 ? (
        <EmptyState
          bird="magpie"
          title="Create a project first"
          description="A form lives in a project, under the project's address."
          action={
            <Link href="/dashboard/projects" className={buttonVariants()}>
              Go to Projects
            </Link>
          }
        />
      ) : (
        <Card variant="flat">
          <CardHeader>
            <CardTitle>
              <h2>New form</h2>
            </CardTitle>
            <CardDescription>
              Starts as a draft. Nothing is public until you publish.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CreateForm projects={projects.map((p) => ({ id: p.id, name: p.name }))} />
          </CardContent>
        </Card>
      )}

      {projects.length > 0 && forms.length === 0 ? (
        <EmptyState
          bird="magpie"
          title="No forms yet"
          description="Name your first form above, then add questions in the builder."
        />
      ) : null}

      {forms.length > 0 ? (
        <Card variant="flat">
          <CardHeader>
            <CardTitle>
              <h2>Your forms</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="grid divide-y" aria-label="Forms">
              {forms.map((f) => (
                <li
                  key={f.id}
                  className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="grid min-w-0 gap-0.5">
                    <span className="flex min-w-0 items-center gap-2">
                      <Link
                        href={`/dashboard/forms/${f.id}`}
                        className="truncate font-semibold underline-offset-4 hover:underline"
                      >
                        {f.name}
                      </Link>
                      {f.status === "published" ? (
                        <Badge variant="tool">Live</Badge>
                      ) : (
                        <Badge variant="outline">Draft</Badge>
                      )}
                    </span>
                    <span className="truncate text-sm text-muted-foreground">
                      {pagesHost(site, f.projectSlug)}/{f.slug} ·{" "}
                      {f.questionCount === 1 ? "1 question" : `${f.questionCount} questions`} ·
                      Edited {updated.format(f.updatedAt)} UTC
                    </span>
                  </div>
                  <FormRowActions id={f.id} name={f.name} />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
