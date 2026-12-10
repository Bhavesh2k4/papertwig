import { FormId, formProblems, formUrl, pagesHost } from "@papertwig/core";
import { getForm } from "@papertwig/db/form";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { pagesSite, withWorkspace } from "@/lib/server.ts";
import { Builder } from "./builder/builder";
import { FormNav } from "./form-nav";

export const metadata: Metadata = { title: "Form builder" };
export const dynamic = "force-dynamic";

// The builder for one form (Phase 3 slice 4). A form id that is not a UUID, or belongs to
// another workspace, is a 404 like any missing page.
export default async function FormBuilderPage({ params }: { params: Promise<{ formId: string }> }) {
  const parsed = FormId.safeParse((await params).formId);
  if (!parsed.success) notFound();
  const form = await withWorkspace(({ db, workspace }) => getForm(workspace.id, db, parsed.data));
  if (!form) notFound();
  const site = pagesSite();

  return (
    <div data-tool="forms" className="grid gap-6">
      <Builder
        id={form.id}
        initial={{ name: form.name, draft: form.draft, revision: form.revision }}
        url={formUrl(site, form.projectSlug, form.slug)}
        filesOrigin={`${site.protocol}//${pagesHost(site, form.projectSlug)}`}
        published={form.published}
        problems={formProblems(form.draft)}
        nav={<FormNav formId={form.id} current="builder" />}
      />
    </div>
  );
}
