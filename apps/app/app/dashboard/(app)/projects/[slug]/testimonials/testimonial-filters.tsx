import {
  isFiltered,
  SEARCH_MAX,
  type TestimonialFilters,
  testimonialsHref,
} from "@papertwig/core/testimonial-organise";
import { Button, buttonVariants } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import Link from "next/link";
import { NativeSelect } from "../../../forms/native-select";

// The approval queue's search and filters (Phase 8 slice 4): a plain GET form, so it works
// before any script loads. The tab stays; Clear keeps only the tab.

const RATINGS = [
  { value: 5, label: "5 stars" },
  { value: 4, label: "4+ stars" },
  { value: 3, label: "3+ stars" },
  { value: 2, label: "2+ stars" },
] as const;

export function TestimonialFiltersBar({
  base,
  filters,
  tags,
}: {
  base: string;
  filters: TestimonialFilters;
  /** The project's tags, for the tag menu. */
  tags: string[];
}) {
  // A tag in the address that is no longer among the project's still shows as chosen.
  const options = filters.tag && !tags.includes(filters.tag) ? [filters.tag, ...tags] : tags;
  return (
    <search aria-label="Search testimonials">
      <form
        method="get"
        action={base}
        // A new address resets the fields (Clear is a link, not a reset).
        key={testimonialsHref(base, filters)}
        className="flex flex-wrap items-center gap-2"
      >
        {filters.show !== "pending" ? (
          <input type="hidden" name="show" value={filters.show} />
        ) : null}
        <Label htmlFor="testimonial-search" className="sr-only">
          Search testimonials
        </Label>
        <Input
          id="testimonial-search"
          type="search"
          name="q"
          defaultValue={filters.q}
          maxLength={SEARCH_MAX}
          placeholder="Search words, names and roles"
          className="min-w-0 grow basis-56"
        />
        <Label htmlFor="testimonial-rating" className="sr-only">
          Rating
        </Label>
        <NativeSelect
          id="testimonial-rating"
          name="rating"
          defaultValue={filters.rating ?? ""}
          className="basis-32 max-sm:grow sm:basis-40"
        >
          <option value="">Any rating</option>
          {RATINGS.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </NativeSelect>
        {options.length > 0 ? (
          <>
            <Label htmlFor="testimonial-tag" className="sr-only">
              Tag
            </Label>
            <NativeSelect
              id="testimonial-tag"
              name="tag"
              defaultValue={filters.tag ?? ""}
              className="basis-32 max-sm:grow sm:basis-40"
            >
              <option value="">Any tag</option>
              {options.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </NativeSelect>
          </>
        ) : null}
        <Button type="submit" variant="outline">
          Filter
        </Button>
        {isFiltered(filters) ? (
          <Link
            href={testimonialsHref(base, { show: filters.show, q: "" })}
            className={buttonVariants({ variant: "ghost" })}
          >
            Clear
          </Link>
        ) : null}
      </form>
    </search>
  );
}
