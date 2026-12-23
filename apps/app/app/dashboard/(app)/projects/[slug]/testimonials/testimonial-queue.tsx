import {
  initialsOf,
  LISTED_TESTIMONIALS,
  type TestimonialStatus,
} from "@papertwig/core/testimonial";
import {
  isFiltered,
  type TestimonialFilters,
  testimonialsHref,
} from "@papertwig/core/testimonial-organise";
import type { OwnerTestimonial } from "@papertwig/db/testimonial";
import { Badge } from "@papertwig/ui/components/badge";
import { buttonVariants } from "@papertwig/ui/components/button";
import { cn } from "@papertwig/ui/lib/utils";
import { StarIcon } from "lucide-react";
import Link from "next/link";
import { PostSource, VideoSource } from "./post-source";
import { SelectAll, TestimonialActions } from "./testimonial-actions";
import { TestimonialFiltersBar } from "./testimonial-filters";
import { AddTag, EditTags } from "./testimonial-tags";

// The approval queue (Dandelion Testimonials, Phase 8 slice 3): tabs for Waiting, Approved
// and Rejected with their counts, the newest LISTED_TESTIMONIALS of the open tab, each with
// its own buttons and a checkbox for the buttons above the list. Slice 4: search, filters by
// rating and tag (kept by the tabs), and each one's tags.

export const QUEUE_TABS = [
  { key: "pending", label: "Waiting" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
] as const satisfies readonly { key: TestimonialStatus; label: string }[];

const EMPTY: Record<TestimonialStatus, string> = {
  pending: "Nothing waiting. Share the form's link with your customers, or add your own above.",
  approved: "Nothing approved yet. Approve the ones waiting.",
  rejected: "Nothing rejected.",
};

const BULK = "testimonials-bulk";
const SOURCE_LABEL = {
  form: null,
  manual: "Added by hand",
  import: "Imported",
  response: "From a form response",
  social: null,
} as const;
const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const tabClass =
  "inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-[0.8125rem] font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10";

export function TestimonialQueue({
  projectId,
  base,
  filters,
  counts,
  testimonials,
  tags,
  canDelete,
}: {
  projectId: string;
  /** The page's own address; the tab and filters go in its query. */
  base: string;
  filters: TestimonialFilters;
  counts: Record<TestimonialStatus, number>;
  testimonials: OwnerTestimonial[];
  /** The project's tags. */
  tags: string[];
  canDelete: boolean;
}) {
  const { show } = filters;
  const filtered = isFiltered(filters);
  return (
    <section aria-labelledby="queue-heading" className="grid gap-3">
      <h2 id="queue-heading" className="font-semibold">
        Testimonials
      </h2>
      <nav
        aria-label="Filter testimonials"
        className="flex flex-wrap gap-0.5 justify-self-start rounded-[9px] border border-border bg-card p-[3px]"
      >
        {QUEUE_TABS.map((t) => (
          <Link
            key={t.key}
            href={testimonialsHref(base, { ...filters, show: t.key })}
            aria-current={show === t.key ? "page" : undefined}
            className={cn(tabClass, show === t.key && "bg-muted font-semibold text-foreground")}
          >
            {t.label}
            <span className="font-medium text-subtle-foreground tabular-nums">{counts[t.key]}</span>
          </Link>
        ))}
      </nav>
      <TestimonialFiltersBar base={base} filters={filters} tags={tags} />
      {counts[show] > LISTED_TESTIMONIALS ? (
        <p className="text-sm text-muted-foreground">
          {filtered
            ? `The newest ${LISTED_TESTIMONIALS} that match are shown.`
            : `The newest ${LISTED_TESTIMONIALS} are shown.`}
        </p>
      ) : null}
      {testimonials.length === 0 ? (
        <div className="grid justify-items-center gap-3 rounded-xl border border-border bg-card px-[18px] py-8 text-center text-sm text-muted-foreground">
          <p>{filtered ? "No testimonials here match." : EMPTY[show]}</p>
          {filtered ? (
            <Link
              href={testimonialsHref(base, { show, q: "" })}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Clear the filters
            </Link>
          ) : null}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SelectAll formName={BULK} />
            <div className="flex flex-wrap items-start gap-2">
              <AddTag projectId={projectId} formName={BULK} known={tags} />
              <TestimonialActions
                formName={BULK}
                projectId={projectId}
                show={show}
                canDelete={canDelete}
              />
            </div>
          </div>
          <ul
            className="divide-y divide-divider overflow-hidden rounded-xl border border-border bg-card"
            data-testid="owner-testimonials"
          >
            {testimonials.map((t) => (
              <Row
                key={t.id}
                t={t}
                projectId={projectId}
                base={base}
                filters={filters}
                known={tags}
                canDelete={canDelete}
              />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Row({
  t,
  projectId,
  base,
  filters,
  known,
  canDelete,
}: {
  t: OwnerTestimonial;
  projectId: string;
  base: string;
  filters: TestimonialFilters;
  known: string[];
  canDelete: boolean;
}) {
  return (
    <li className="grid grid-cols-[auto_auto_1fr] gap-x-3 gap-y-2 px-[18px] py-4">
      <input
        type="checkbox"
        name="ids"
        value={t.id}
        form={BULK}
        aria-label={`Select the testimonial of ${t.authorName}`}
        className="mt-3 size-4 accent-primary"
      />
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
          {t.post?.handle ? (
            <span className="text-sm break-all text-muted-foreground">{t.post.handle}</span>
          ) : null}
        </p>
        {t.rating === null ? null : <Stars rating={t.rating} />}
        {t.post ? <PostSource post={t.post} /> : null}
        {t.video ? <VideoSource video={t.video} /> : null}
        <p className="text-sm whitespace-pre-line break-words">{t.text}</p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-subtle-foreground">
          {t.status === "pending" ? <Badge variant="tool">Waiting for approval</Badge> : null}
          {SOURCE_LABEL[t.source] ? <span>{SOURCE_LABEL[t.source]}</span> : null}
          <time dateTime={t.createdAt.toISOString()}>{date.format(t.createdAt)}</time>
        </p>
        {t.tags.length > 0 ? (
          <ul aria-label="Tags" className="flex flex-wrap gap-1">
            {t.tags.map((tag) => (
              <li key={tag}>
                <Badge
                  variant="secondary"
                  render={<Link href={testimonialsHref(base, { ...filters, tag })} />}
                  aria-label={`Show testimonials tagged ${tag}`}
                >
                  {tag}
                </Badge>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-1 flex flex-wrap items-start gap-2">
          <TestimonialActions
            formName={`testimonial-${t.id}`}
            projectId={projectId}
            show={filters.show}
            canDelete={canDelete}
            ids={[t.id]}
            name={t.authorName}
          />
          <EditTags
            projectId={projectId}
            id={t.id}
            name={t.authorName}
            tags={t.tags}
            known={known}
          />
        </div>
      </div>
    </li>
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
