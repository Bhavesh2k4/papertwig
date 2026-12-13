import { settingsOf } from "@papertwig/core/form-access";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { pagesSite } from "@/lib/server.ts";
import { FormView, loadForm } from "./form-view";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ formSlug: string }> };
type Search = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// A published form at `<project>.<pages domain>/<form slug>` (Phase 3 slice 5). The form
// itself, shared with the embedded one, is in form-view.tsx.

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const form = await loadForm((await params).formSlug);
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
  return <FormView formSlug={(await params).formSlug} search={await searchParams} embed={false} />;
}

/** `https://acme.papertwig.link`: link previews need absolute addresses. */
async function pageOrigin(): Promise<string> {
  const host = (await headers()).get("host") ?? "";
  return `${pagesSite().protocol}//${host}`;
}
