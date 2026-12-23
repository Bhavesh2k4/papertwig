import { canManageWorkspace, pagesHost } from "@papertwig/core";
import {
  isCleanQuery,
  parseTestimonialFilters,
  testimonialsHref,
} from "@papertwig/core/testimonial-organise";
import { testimonialOverview } from "@papertwig/db/testimonial";
import { buttonVariants } from "@papertwig/ui/components/button";
import { PlantMark, plantOfTool } from "@papertwig/ui/marks";
import { ExternalLinkIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { pagesSite } from "@/lib/server.ts";
import { CopyButton } from "../../../../copy-button";
import { HeldNotice } from "../../../../held-notice";
import { projectHref } from "../../../../nav";
import { PageFrame } from "../../../../page-frame";
import { withProject } from "../../../../project-context";
import { AddPostForm } from "./add-post";
import { CollectionSwitch } from "./collection-form";
import { ImportTestimonialsForm } from "./import-testimonials";
import { AddTestimonialForm } from "./own-testimonials";
import { TestimonialQueue } from "./testimonial-queue";
import { TestimonialsNav } from "./testimonials-nav";

export const metadata: Metadata = { title: "Dandelion Testimonials" };
export const dynamic = "force-dynamic";

// One project's testimonials (Dandelion Testimonials, Phase 8 slices 1 to 3): before
// anything is collected, an empty state that turns the collection form on; then the form's
// link and switch, and the approval queue (testimonial-queue.tsx): Waiting, Approved and
// Rejected, newest first (`?show=`), with search, filters and tags (slice 4: `?q=`,
// `?rating=`, `?tag=`). In both, the owner can add one by hand or import a CSV (slice 2).
// Owner and members alike; deleting is the owner's. Slice 7: a Walls section beside it.

export default async function TestimonialsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const filters = parseTestimonialFilters(query);
  const { project, overview, plan, owner } = await withProject(
    slug,
    async ({ db, workspace, project }) => ({
      project,
      overview: await testimonialOverview(workspace.id, db, project.id, filters),
      plan: workspace.plan,
      owner: canManageWorkspace(workspace.role),
    }),
  );
  if (!overview) notFound();
  const base = projectHref(project.slug, "/testimonials");
  // The search form sends its empty fields too: the clean address says the same.
  if (!isCleanQuery(query, filters)) redirect(testimonialsHref(base, filters));
  const site = pagesSite();
  const host = pagesHost(site, project.slug);
  const formUrl = `${site.protocol}//${host}/testimonial`;

  const viewForm = overview.open ? (
    <a
      href={formUrl}
      target="_blank"
      rel="noopener"
      className={buttonVariants({ variant: "outline", size: "sm" })}
    >
      <ExternalLinkIcon aria-hidden />
      <span className="max-sm:sr-only">View form</span>
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  ) : null;
  const empty = !overview.open && overview.total === 0;

  // One tree in both states, with the owner's forms in the same place: adding the first
  // testimonial ends the empty state without closing the form or losing its message.
  return (
    <PageFrame actions={viewForm}>
      <div data-tool="testimonials" className="grid gap-6">
        <TestimonialsNav base={base} current="list" />
        <HeldNotice held={{ testimonials: overview.hidden }} plan={plan} owner={owner} />
        {empty ? (
          <EmptyIntro projectId={project.id} host={host} />
        ) : (
          <Collection projectId={project.id} open={overview.open} formUrl={formUrl} />
        )}
        <OwnTestimonials projectId={project.id} />
        {empty ? null : (
          <TestimonialQueue
            projectId={project.id}
            base={base}
            filters={filters}
            counts={overview.counts}
            testimonials={overview.testimonials}
            tags={overview.tags}
            canDelete={owner}
          />
        )}
      </div>
    </PageFrame>
  );
}

/** Before anything is collected or added: what the collection form is, and its switch. */
function EmptyIntro({ projectId, host }: { projectId: string; host: string }) {
  return (
    <div className="mt-12 mb-4 flex flex-col items-center text-center">
      <PlantMark plant={plantOfTool.testimonials} size={128} />
      <h2 className="mt-5 font-display text-2xl font-extrabold tracking-[-0.03em]">
        No testimonials yet
      </h2>
      <p className="mt-2 max-w-sm text-sm text-pretty text-muted-foreground">
        Turn on a page where people leave a testimonial, at{" "}
        <span className="font-mono text-[0.8125rem] text-foreground">{host}/testimonial</span>. Each
        one waits for your approval.
      </p>
      <div className="mt-6">
        <CollectionSwitch projectId={projectId} open label="Turn on collection form" />
      </div>
    </div>
  );
}

/** The collection form's state, link and switch. */
function Collection({
  projectId,
  open,
  formUrl,
}: {
  projectId: string;
  open: boolean;
  formUrl: string;
}) {
  return (
    <section
      aria-labelledby="collection-heading"
      className="grid gap-3 rounded-xl border border-border bg-card p-[18px]"
    >
      <h2 id="collection-heading" className="font-semibold">
        Collection form
      </h2>
      {open ? (
        <>
          <p className="text-sm text-muted-foreground">
            On: anyone with the link can leave a testimonial. Each one waits for your approval.
          </p>
          <p className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
            <span className="min-w-0 truncate font-mono text-[0.8125rem]">{formUrl}</span>
            <CopyButton value={formUrl} label="Copy link to the collection form" />
          </p>
          <CollectionSwitch projectId={projectId} open={false} label="Turn off" variant="outline" />
        </>
      ) : (
        <>
          <p role="status" className="text-sm text-muted-foreground">
            Off: the form's page is not found. Nothing is deleted.
          </p>
          <CollectionSwitch projectId={projectId} open label="Turn on" />
        </>
      )}
    </section>
  );
}

/** Testimonials the owner already has: by hand or from a CSV file (slice 2), or a social post (slice 6). */
function OwnTestimonials({ projectId }: { projectId: string }) {
  const panel = "group rounded-xl border border-border bg-card";
  const summary =
    "cursor-pointer rounded-xl px-[18px] py-3 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <section aria-labelledby="own-heading" className="grid gap-3">
      <h2 id="own-heading" className="font-semibold">
        Add your own
      </h2>
      <details className={panel}>
        <summary className={summary}>Add a testimonial by hand</summary>
        <div className="border-t border-divider px-[18px] py-4">
          <AddTestimonialForm projectId={projectId} />
        </div>
      </details>
      <details className={panel}>
        <summary className={summary}>Import from a CSV file</summary>
        <div className="border-t border-divider px-[18px] py-4">
          <ImportTestimonialsForm projectId={projectId} />
        </div>
      </details>
      <details className={panel}>
        <summary className={summary}>Add a social post</summary>
        <div className="border-t border-divider px-[18px] py-4">
          <AddPostForm projectId={projectId} />
        </div>
      </details>
    </section>
  );
}
