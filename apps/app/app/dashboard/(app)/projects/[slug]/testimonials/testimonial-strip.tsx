import type { TestimonialStatus } from "@papertwig/core/testimonial";
import {
  isFiltered,
  SEARCH_MAX,
  type TestimonialFilters,
  testimonialsHref,
} from "@papertwig/core/testimonial-organise";
import { cn } from "@papertwig/ui/lib/utils";
import { LayoutGridIcon, ListIcon, SearchIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { FilterMenu } from "./filter-menu";

const TABS = [
  ["pending", "Waiting"],
  ["approved", "Approved"],
  ["rejected", "Rejected"],
] as const satisfies readonly (readonly [TestimonialStatus, string])[];
const LOOKS = [
  [undefined, "Cards", LayoutGridIcon],
  ["list", "List", ListIcon],
] as const;
const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";
const CELL =
  "inline-flex h-11 shrink-0 items-center gap-1.5 text-[0.8125rem] text-muted-foreground hover:text-foreground";
const CURRENT = "bg-card font-medium text-foreground shadow-[0_1px_0_var(--card)]";

// The strip over the testimonials: the three states with their counts, the search (a plain
// GET form, so it works before any script loads), the filters, and cards or a list.
export function TestimonialStrip({
  base,
  filters,
  counts,
  tags,
}: {
  base: string;
  filters: TestimonialFilters;
  counts: Record<TestimonialStatus, number>;
  tags: string[];
}) {
  const { show, q, rating, tag, as } = filters;
  // Any change of what is listed starts again from the first page.
  const href = (change: Partial<TestimonialFilters>) =>
    testimonialsHref(base, { ...filters, page: undefined, ...change });
  const kept = { show: show === "pending" ? undefined : show, rating, tag, as };
  return (
    <div className="flex max-md:flex-wrap">
      <nav
        aria-label="Filter testimonials"
        className="flex max-md:w-full max-md:border-b max-md:border-border"
      >
        {TABS.map(([key, label]) => (
          <Link
            key={key}
            href={href({ show: key })}
            aria-current={show === key ? "page" : undefined}
            className={cn(
              CELL,
              FOCUS,
              "border-r border-border px-3.5 sm:px-[18px]",
              show === key && CURRENT,
            )}
          >
            {label}
            <span className="font-normal text-subtle-foreground tabular-nums">{counts[key]}</span>
          </Link>
        ))}
      </nav>
      <search className="ml-auto min-w-0 max-md:grow max-md:basis-32">
        <form action={base} key={href({})} className="relative h-11">
          {Object.entries(kept).map(([name, value]) =>
            value === undefined ? null : (
              <input key={name} type="hidden" name={name} value={value} />
            ),
          )}
          <label htmlFor="testimonial-search" className="sr-only">
            Find a testimonial
          </label>
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-subtle-foreground"
          />
          <input
            id="testimonial-search"
            name="q"
            type="search"
            defaultValue={q}
            maxLength={SEARCH_MAX}
            placeholder="Find a testimonial"
            className={cn(
              "h-full w-full bg-transparent pr-3 pl-8.5 text-[0.8125rem] placeholder:text-subtle-foreground md:w-44 [&::-webkit-search-cancel-button]:appearance-none",
              FOCUS,
            )}
          />
        </form>
      </search>
      {isFiltered(filters) ? (
        <Link
          href={href({ q: "", rating: undefined, tag: undefined })}
          aria-label="Clear the search and filters"
          className={cn(CELL, FOCUS, "border-l border-border px-3")}
        >
          <XIcon aria-hidden className="size-3.5" />
        </Link>
      ) : null}
      <FilterMenu
        base={base}
        filters={filters}
        tags={tags}
        className={cn(CELL, FOCUS, "border-l border-border px-3.5")}
      />
      <nav aria-label="Layout" className="flex border-l border-border">
        {LOOKS.map(([key, label, Icon]) => (
          <Link
            key={label}
            // The same testimonials in the other look, so the page stays.
            href={testimonialsHref(base, { ...filters, as: key })}
            aria-label={label}
            title={label}
            aria-current={as === key ? "page" : undefined}
            className={cn(CELL, FOCUS, "w-11 justify-center", as === key && CURRENT)}
          >
            <Icon aria-hidden className="size-4" />
          </Link>
        ))}
      </nav>
    </div>
  );
}
