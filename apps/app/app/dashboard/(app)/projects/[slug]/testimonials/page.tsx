import { pagesHost } from "@papertwig/core";
import { initialsOf } from "@papertwig/core/testimonial";
import {
  LISTED_TESTIMONIALS,
  type OwnerTestimonial,
  testimonialOverview,
} from "@papertwig/db/testimonial";
import { Badge } from "@papertwig/ui/components/badge";
import { buttonVariants } from "@papertwig/ui/components/button";
import { PlantMark, plantOfTool } from "@papertwig/ui/marks";
import { ExternalLinkIcon, StarIcon } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { pagesSite } from "@/lib/server.ts";
import { CopyButton } from "../../../../copy-button";
import { PageFrame } from "../../../../page-frame";
import { withProject } from "../../../../project-context";
import { CollectionSwitch } from "./collection-form";

export const metadata: Metadata = { title: "Dandelion Testimonials" };
export const dynamic = "force-dynamic";

// One project's testimonials (Dandelion Testimonials, Phase 8 slice 1): before anything is
// collected, an empty state that turns the collection form on; then the form's link and
// switch, and what came in, newest first. Approving and rejecting are slice 3; until then
// everything waits. Owner and members alike.

const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default async function TestimonialsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { project, overview } = await withProject(slug, async ({ db, workspace, project }) => ({
    project,
    overview: await testimonialOverview(workspace.id, db, project.id),
  }));
  if (!overview) notFound();
  const site = pagesSite();
  const host = pagesHost(site, project.slug);
  const formUrl = `${site.protocol}//${host}/testimonial`;

  if (!overview.open && overview.total === 0) {
    return (
      <PageFrame>
        <div data-tool="testimonials" className="mt-12 flex flex-col items-center text-center">
          <PlantMark plant={plantOfTool.testimonials} size={128} />
          <h2 className="mt-5 font-display text-2xl font-extrabold tracking-[-0.03em]">
            No testimonials yet
          </h2>
          <p className="mt-2 max-w-sm text-sm text-pretty text-muted-foreground">
            Turn on a page where people leave a testimonial, at{" "}
            <span className="font-mono text-[0.8125rem] text-foreground">{host}/testimonial</span>.
            Each one waits for your approval.
          </p>
          <div className="mt-6">
            <CollectionSwitch projectId={project.id} open label="Turn on collection form" />
          </div>
        </div>
      </PageFrame>
    );
  }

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

  return (
    <PageFrame actions={viewForm}>
      <div data-tool="testimonials" className="grid gap-6">
        <section
          aria-labelledby="collection-heading"
          className="grid gap-3 rounded-xl border border-border bg-card p-[18px]"
        >
          <h2 id="collection-heading" className="font-semibold">
            Collection form
          </h2>
          {overview.open ? (
            <>
              <p className="text-sm text-muted-foreground">
                On: anyone with the link can leave a testimonial. Each one waits for your approval.
              </p>
              <p className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
                <span className="min-w-0 truncate font-mono text-[0.8125rem]">{formUrl}</span>
                <CopyButton value={formUrl} label="Copy link to the collection form" />
              </p>
              <CollectionSwitch
                projectId={project.id}
                open={false}
                label="Turn off"
                variant="outline"
              />
            </>
          ) : (
            <>
              <p role="status" className="text-sm text-muted-foreground">
                Off: the form's page is not found. Nothing is deleted.
              </p>
              <CollectionSwitch projectId={project.id} open label="Turn on" />
            </>
          )}
        </section>
        <section aria-labelledby="received-heading" className="grid gap-3">
          <h2 id="received-heading" className="font-semibold">
            Received{" "}
            <span className="font-medium text-subtle-foreground tabular-nums">
              {overview.total}
            </span>
          </h2>
          {overview.total > LISTED_TESTIMONIALS ? (
            <p className="text-sm text-muted-foreground">
              The newest {LISTED_TESTIMONIALS} are shown.
            </p>
          ) : null}
          <TestimonialList testimonials={overview.testimonials} />
        </section>
      </div>
    </PageFrame>
  );
}

function TestimonialList({ testimonials }: { testimonials: OwnerTestimonial[] }) {
  if (testimonials.length === 0) {
    return (
      <p className="rounded-xl border border-border bg-card px-[18px] py-8 text-center text-sm text-muted-foreground">
        Nothing yet. Share the form's link with your customers; what they send shows here.
      </p>
    );
  }
  return (
    <ul
      className="divide-y divide-divider overflow-hidden rounded-xl border border-border bg-card"
      data-testid="owner-testimonials"
    >
      {testimonials.map((t) => (
        <li key={t.id} className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 px-[18px] py-4">
          {t.hasAvatar ? (
            // The app never serves files: this redirects to a short-lived link on the pages host.
            <img
              src={`/dashboard/avatars/${t.id}`}
              alt=""
              width={40}
              height={40}
              className="size-10 rounded-full bg-muted object-cover"
            />
          ) : (
            <span
              aria-hidden
              className="flex size-10 items-center justify-center rounded-full bg-tool-soft text-sm font-semibold text-tool-ink"
            >
              {initialsOf(t.authorName)}
            </span>
          )}
          <div className="grid min-w-0 gap-1.5">
            <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="font-semibold break-words">{t.authorName}</span>
              {t.authorRole ? (
                <span className="text-sm break-words text-muted-foreground">{t.authorRole}</span>
              ) : null}
            </p>
            <Stars rating={t.rating} />
            <p className="text-sm whitespace-pre-line break-words">{t.text}</p>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-subtle-foreground">
              {t.status === "pending" ? <Badge variant="tool">Waiting for approval</Badge> : null}
              <time dateTime={t.createdAt.toISOString()}>{date.format(t.createdAt)}</time>
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Stars({ rating }: { rating: number }) {
  return (
    <p className="flex gap-0.5 text-foreground" role="img" aria-label={`${rating} of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <StarIcon
          key={n}
          aria-hidden
          className={n <= rating ? "size-4 fill-current" : "size-4 text-subtle-foreground"}
        />
      ))}
    </p>
  );
}
