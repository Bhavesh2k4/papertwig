import {
  AVAILABILITY_MESSAGES,
  answeredCookie,
  availability,
  prefillFromLink,
  readCookie,
  settingsOf,
  unlockCookie,
  withPlan,
} from "@papertwig/core/form-access";
import { checkUnlock } from "@papertwig/core/form-password";
import { hiddenFromLink } from "@papertwig/core/form-recall";
import { formUrl, projectFromHost } from "@papertwig/core/pages-url";
import { findLiveForm, readLiveDefinition } from "@papertwig/db/public-form";
import { countResponses } from "@papertwig/db/public-submission";
import { workspacePlan } from "@papertwig/db/workspace";
import { readSnapshot } from "@papertwig/platform/snapshots";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { loadLiveForm } from "@/lib/live-form.ts";
import { pagesSite, snapshots, turnstileSiteKey, withPagesDb } from "@/lib/server.ts";
import { PasswordPrompt } from "./password-prompt";
import { PublicForm } from "./public-form";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ formSlug: string }> };
type Search = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// A published form at `<project>.<pages domain>/<form slug>` (Phase 3 slice 5). Metadata
// and the page share one load per request. Builder refresh (DECISIONS 2026-12-12): the
// workspace's plan trims paid features, a password keeps the questions on the server until
// this browser unlocks the form, and a closed, full or already answered form says so
// instead of showing questions. The submit route checks all of it again.
const load = cache(async (formSlug: string) => {
  const host = (await headers()).get("host");
  return withPagesDb(async (db) => {
    const form = await loadLiveForm(pagesSite(), host, formSlug, {
      findLive: (project, slug) => findLiveForm(db, project, slug),
      readFromKv: (versionId) => readSnapshot(snapshots(), versionId),
      readFromDb: (live) => readLiveDefinition(db, live),
    });
    if (!form) return null;
    const definition = withPlan(form.definition, workspacePlan(form.workspaceId));
    const cap = settingsOf(definition).maxResponses;
    const responses = cap ? await countResponses(db, form.workspaceId, form.formId) : 0;
    return { ...form, definition, responses };
  });
});

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const form = await load((await params).formSlug);
  if (!form) return { title: "Form not found" };
  const preview = settingsOf(form.definition).preview;
  const title = preview.title || form.name;
  const description = preview.description || undefined;
  const origin = await pageOrigin();
  const file = (id: string) => `${origin}/files/${id}`;
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: preview.imageId ? [{ url: file(preview.imageId) }] : undefined,
    },
    icons: preview.faviconId ? { icon: file(preview.faviconId) } : undefined,
  };
}

export default async function FormPage({ params, searchParams }: Params & Search) {
  const { formSlug } = await params;
  const form = await load(formSlug);
  if (!form) notFound();
  const link = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams))
    if (typeof v === "string") link.set(k, v);
  const cookies = (await headers()).get("cookie");

  const heading = <h1 className="font-display text-h3 font-extrabold">{form.name}</h1>;
  const frame = (body: React.ReactNode) => (
    <main data-tool="forms" className="mx-auto grid max-w-2xl gap-8 px-4 py-10 sm:px-8">
      {heading}
      {body}
    </main>
  );

  if (
    form.passwordHash !== null &&
    !(await checkUnlock(
      form.passwordHash,
      form.formId,
      readCookie(cookies, unlockCookie(form.formId)),
    ))
  ) {
    return frame(
      <PasswordPrompt formSlug={formSlug} link={link} failed={link.get("unlock") === "failed"} />,
    );
  }

  const open = availability(form.definition, {
    now: new Date(),
    responses: form.responses,
    answeredBefore: readCookie(cookies, answeredCookie(form.formId)) === "1",
  });
  if (open !== "open") {
    return frame(
      <p role="status" className="text-lg text-muted-foreground">
        {AVAILABILITY_MESSAGES[open]}
      </p>,
    );
  }

  const site = pagesSite();
  const host = (await headers()).get("host") ?? "";
  const project = projectFromHost(site, host);
  return frame(
    <PublicForm
      formSlug={formSlug}
      versionId={form.versionId}
      definition={form.definition}
      hidden={hiddenFromLink(form.definition, link)}
      initial={prefillFromLink(form.definition, link)}
      shareUrl={project ? formUrl(site, project, formSlug) : undefined}
      turnstileSiteKey={turnstileSiteKey()}
    />,
  );
}

/** `https://acme.papertwig.link`: link previews need absolute addresses. */
async function pageOrigin(): Promise<string> {
  const host = (await headers()).get("host") ?? "";
  return `${pagesSite().protocol}//${host}`;
}
