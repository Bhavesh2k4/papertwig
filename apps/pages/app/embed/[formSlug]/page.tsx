import type { Metadata } from "next";
import { FormView, loadForm } from "../../[formSlug]/form-view";
import { EmbedFrame } from "./embed-frame";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ formSlug: string }> };
type Search = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// GET /embed/<form slug>: a published form inside a customer's page, in the iframe the
// embed loader (apps/widget) puts there (Phase 5 slice 1). The only pages route any site
// may frame (lib/security-headers.ts). Kept out of search results: the hosted page is the
// form's address.

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const form = await loadForm((await params).formSlug);
  return { title: form ? form.name : "Form not found", robots: { index: false } };
}

export default async function EmbedPage({ params, searchParams }: Params & Search) {
  return (
    <>
      <EmbedFrame />
      <FormView formSlug={(await params).formSlug} search={await searchParams} embed />
    </>
  );
}
