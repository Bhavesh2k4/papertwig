import { canManageWorkspace, pagesHost } from "@papertwig/core";
import { hasFeature, PLANS } from "@papertwig/core/plans";
import { paymentConnectionOf } from "@papertwig/db/payment-connection";
import { collectSettings } from "@papertwig/db/testimonial-collect";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { pagesSite } from "@/lib/server.ts";
import { projectHref } from "../../../../../nav";
import { PageFrame } from "../../../../../page-frame";
import { withProject } from "../../../../../project-context";
import { TestimonialsNav } from "../testimonials-nav";
import { CollectEditor } from "./collect-editor";

export const metadata: Metadata = { title: "Collect · Dandelion Testimonials" };
export const dynamic = "force-dynamic";

// The public page where customers leave a testimonial: its link and switch, its words,
// questions and look, and the page itself. Owner and members alike, as collecting is
// everyday work.
export default async function CollectPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { project, workspace, settings, payments } = await withProject(
    slug,
    async ({ db, workspace, project }) => ({
      project,
      workspace,
      settings: await collectSettings(workspace.id, db, project.id),
      payments: await paymentConnectionOf(workspace.id, db, project.id),
    }),
  );
  if (!settings) notFound();
  const site = pagesSite();
  const origin = `${site.protocol}//${pagesHost(site, project.slug)}`;
  return (
    <PageFrame>
      <div data-tool="testimonials" className="grid grid-cols-[minmax(0,1fr)] gap-6">
        <TestimonialsNav base={projectHref(project.slug, "/testimonials")} current="collect" />
        <CollectEditor
          project={{ id: project.id, name: project.name }}
          url={`${origin}/testimonial`}
          open={settings.open}
          page={settings.page}
          logo={settings.logoId ? `${origin}/files/logo/${settings.logoId}` : null}
          logoAllowed={hasFeature(workspace.plan, "logo")}
          badge={!PLANS[workspace.plan].badgeRemovable}
          payments={payments}
          purchaseAllowed={hasFeature(workspace.plan, "verifiedPurchase")}
          owner={canManageWorkspace(workspace.role)}
        />
      </div>
    </PageFrame>
  );
}
