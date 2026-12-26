import { canManageWorkspace, pagesHost } from "@papertwig/core";
import { TESTIMONIALS_PAGE, type TestimonialStatus } from "@papertwig/core/testimonial";
import {
  isCleanQuery,
  isFiltered,
  parseTestimonialFilters,
  type TestimonialFilters,
  testimonialsHref,
} from "@papertwig/core/testimonial-organise";
import { testimonialOverview } from "@papertwig/db/testimonial";
import { buttonVariants } from "@papertwig/ui/components/button";
import { EmptyState } from "@papertwig/ui/components/empty-state";
import { plantOfTool } from "@papertwig/ui/marks";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { pagesSite } from "@/lib/server.ts";
import { CopyButton } from "../../../../copy-button";
import { HeldNotice } from "../../../../held-notice";
import { projectHref } from "../../../../nav";
import { PageFrame } from "../../../../page-frame";
import { withProject } from "../../../../project-context";
import { AddMenu } from "./add-menu";
import { CollectionSwitch } from "./collection-form";
import { TestimonialBoard } from "./testimonial-board";
import { TestimonialStrip } from "./testimonial-strip";
import { TestimonialsNav } from "./testimonials-nav";

export const metadata: Metadata = { title: "Dandelion Testimonials" };
export const dynamic = "force-dynamic";

const EMPTY: Record<TestimonialStatus, string> = {
  pending: "Nothing waiting. You're up to date.",
  approved: "Nothing approved yet.",
  rejected: "Nothing rejected.",
};

// One project's testimonials (Dandelion Testimonials): Waiting, Approved and Rejected, newest
// first, as cards or a list, a page at a time, with search, filters and tags, all in the
// address (core testimonial-organise.ts). The top bar's Add takes in those the owner already
// has. Owner and members alike; deleting is the owner's. Collect and Walls sit beside it.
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
      overview: await testimonialOverview(workspace.id, db, project.id, filters, TESTIMONIALS_PAGE),
      plan: workspace.plan,
      owner: canManageWorkspace(workspace.role),
    }),
  );
  if (!overview) notFound();
  const base = projectHref(project.slug, "/testimonials");
  // The search form sends its field even when empty: the clean address says the same.
  if (!isCleanQuery(query, filters)) redirect(testimonialsHref(base, filters));

  return (
    <PageFrame actions={<AddMenu projectId={project.id} />}>
      <div data-tool="testimonials" className="grid grid-cols-[minmax(0,1fr)] gap-6">
        <TestimonialsNav base={base} current="list" />
        <HeldNotice held={{ testimonials: overview.hidden }} plan={plan} owner={owner} />
        {overview.total === 0 ? (
          <NoneYet projectId={project.id} slug={project.slug} open={overview.open} />
        ) : (
          <TestimonialBoard
            projectId={project.id}
            base={base}
            filters={filters}
            rows={overview.testimonials}
            known={overview.tags}
            canDelete={owner}
            strip={
              <TestimonialStrip
                base={base}
                filters={filters}
                counts={overview.counts}
                tags={overview.tags}
              />
            }
            empty={
              <p className="rounded-sm border border-border bg-card px-[18px] py-14 text-center text-sm text-muted-foreground">
                {isFiltered(filters) ? "No testimonials match." : EMPTY[filters.show]}
              </p>
            }
            pager={
              <Pager
                base={base}
                filters={filters}
                page={overview.page}
                matched={overview.counts[filters.show]}
              />
            }
          />
        )}
      </div>
    </PageFrame>
  );
}

/** Nothing collected or added: turn the collection page on, or share its link. */
function NoneYet({ projectId, slug, open }: { projectId: string; slug: string; open: boolean }) {
  const site = pagesSite();
  const address = `${pagesHost(site, slug)}/testimonial`;
  return (
    <EmptyState
      plant={plantOfTool.testimonials}
      className="rounded-sm py-14"
      title="No testimonials yet"
      description={
        open
          ? "Send your customers this link. What they write waits here for your approval."
          : "Turn on a page where customers leave one. Each waits here for your approval."
      }
      action={
        open ? (
          <span className="flex min-w-0 items-center gap-1 text-sm">
            <span className="font-mono text-[0.8125rem] break-all">{address}</span>
            <CopyButton
              value={`${site.protocol}//${address}`}
              label="Copy link to the collection form"
            />
          </span>
        ) : (
          <CollectionSwitch projectId={projectId} open label="Turn on collection form" />
        )
      }
    />
  );
}

function Pager({
  base,
  filters,
  page,
  matched,
}: {
  base: string;
  filters: TestimonialFilters;
  page: number;
  matched: number;
}) {
  if (matched <= TESTIMONIALS_PAGE) return null;
  const to = Math.min(page * TESTIMONIALS_PAGE, matched);
  const step = (n: number, label: string) => (
    <Link
      href={testimonialsHref(base, { ...filters, page: n > 1 ? n : undefined })}
      className={buttonVariants({ variant: "outline", size: "sm" })}
    >
      {label}
    </Link>
  );
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center gap-2">
      <p className="mr-auto text-[0.8125rem] text-muted-foreground tabular-nums">
        {(page - 1) * TESTIMONIALS_PAGE + 1}–{to} of {matched.toLocaleString("en-US")}
      </p>
      {page > 1 ? step(page - 1, "Previous") : null}
      {to < matched ? step(page + 1, "Next") : null}
    </nav>
  );
}
