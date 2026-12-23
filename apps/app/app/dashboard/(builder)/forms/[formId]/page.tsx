import {
  canManageWorkspace,
  FormId,
  formProblems,
  formUrl,
  PLANS,
  pagesHost,
} from "@papertwig/core";
import { effectiveQrStyle } from "@papertwig/core/qr";
import { WEBHOOK_EVENT } from "@papertwig/core/webhook-rules";
import { extraResponses } from "@papertwig/db/extra-responses";
import { getForm } from "@papertwig/db/form";
import { getQrStyle } from "@papertwig/db/form-qr";
import { listWebhookEndpoints } from "@papertwig/db/webhook";
import { listWebhookForms } from "@papertwig/db/webhook-forms";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { pagesSite, withWorkspace } from "@/lib/server.ts";
import { Builder } from "./builder/builder";
import type { FormWebhooks } from "./builder/settings-webhooks";
import type { BuilderTab } from "./form-bar";

export const metadata: Metadata = { title: "Form builder" };
export const dynamic = "force-dynamic";

const TABS: readonly BuilderTab[] = ["build", "logic", "settings", "share"];

// The builder for one form (Phase 3 slice 4; full screen since the builder refresh). A form
// id that is not a UUID, or belongs to another workspace, is a 404 like any missing page.
// ?tab= opens Logic, Settings or Share; anything else opens Build.
export default async function FormBuilderPage({
  params,
  searchParams,
}: {
  params: Promise<{ formId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parsed = FormId.safeParse((await params).formId);
  if (!parsed.success) notFound();
  const found = await withWorkspace(async ({ db, workspace }) => {
    const form = await getForm(workspace.id, db, parsed.data);
    if (!form) return null;
    const qrStyle = effectiveQrStyle(await getQrStyle(workspace.id, db, form.id));
    const endpoints = await listWebhookEndpoints(workspace.id, db);
    const choices = await listWebhookForms(workspace.id, db);
    const limit = PLANS[workspace.plan].limits.webhooks;
    // As on the Webhooks page: the account's oldest active endpoints within the plan send.
    const sending = new Set(
      endpoints.filter((e) => e.active && e.olderActive < limit).map((e) => e.id),
    );
    const webhooks: FormWebhooks = {
      // Only those sending form responses (Phase 7 slice 10): the others take no forms.
      endpoints: endpoints
        .filter((e) => e.events.includes(WEBHOOK_EVENT))
        .map((e) => {
          const choice = choices.find((c) => c.endpointId === e.id);
          const allForms = choice?.allForms ?? true;
          return {
            id: e.id,
            url: e.url,
            allForms,
            on: allForms || (choice?.formIds.includes(form.id) ?? false),
            sending: sending.has(e.id),
          };
        }),
      canManage: canManageWorkspace(workspace.role),
    };
    const { stopped } = await extraResponses(db, workspace.id, workspace.plan);
    return { form, plan: workspace.plan, qrStyle, webhooks, stopped };
  });
  if (!found) notFound();
  const { form, plan, qrStyle, webhooks, stopped } = found;
  const site = pagesSite();
  const asked = (await searchParams).tab;
  const tab = TABS.find((t) => t === asked) ?? "build";

  return (
    <Builder
      id={form.id}
      kind={form.kind}
      initial={{ name: form.name, draft: form.draft, revision: form.revision }}
      url={formUrl(site, form.projectSlug, form.slug)}
      filesOrigin={`${site.protocol}//${pagesHost(site, form.projectSlug)}`}
      published={form.published}
      stopped={stopped}
      problems={formProblems(form.draft)}
      plan={plan}
      hasPassword={form.hasPassword}
      qrStyle={qrStyle}
      webhooks={webhooks}
      tab={tab}
    />
  );
}
