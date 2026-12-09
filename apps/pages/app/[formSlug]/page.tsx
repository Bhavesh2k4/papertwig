import { hiddenFromLink } from "@papertwig/core/form-recall";
import { findLiveForm, readLiveDefinition } from "@papertwig/db/public-form";
import { readSnapshot } from "@papertwig/platform/snapshots";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { loadLiveForm } from "@/lib/live-form.ts";
import { pagesSite, snapshots, turnstileSiteKey, withPagesDb } from "@/lib/server.ts";
import { PublicForm } from "./public-form";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ formSlug: string }> };

// A published form at `<project>.<pages domain>/<form slug>` (Phase 3 slice 5). Metadata
// and the page share one load per request.
const load = cache(async (formSlug: string) => {
  const host = (await headers()).get("host");
  return withPagesDb((db) =>
    loadLiveForm(pagesSite(), host, formSlug, {
      findLive: (project, form) => findLiveForm(db, project, form),
      readFromKv: (versionId) => readSnapshot(snapshots(), versionId),
      readFromDb: (live) => readLiveDefinition(db, live),
    }),
  );
});

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const form = await load((await params).formSlug);
  return form ? { title: form.name } : { title: "Form not found" };
}

export default async function FormPage({
  params,
  searchParams,
}: Params & { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { formSlug } = await params;
  const form = await load(formSlug);
  if (!form) notFound();
  const link = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams))
    if (typeof v === "string") link.set(k, v);

  return (
    <main data-tool="forms" className="mx-auto grid max-w-2xl gap-8 px-4 py-10 sm:px-8">
      <h1 className="font-display text-h3 font-extrabold">{form.name}</h1>
      <PublicForm
        formSlug={formSlug}
        versionId={form.versionId}
        definition={form.definition}
        hidden={hiddenFromLink(form.definition, link)}
        turnstileSiteKey={turnstileSiteKey()}
      />
    </main>
  );
}
