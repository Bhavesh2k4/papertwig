"use client";

import { type TestimonialFilters, testimonialsHref } from "@papertwig/core/testimonial-organise";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@papertwig/ui/components/dropdown-menu";
import { ListFilterIcon } from "lucide-react";
import { useRouter } from "next/navigation";

const STARS = [
  ["", "Any"],
  ["5", "5 stars"],
  ["4", "4 and up"],
  ["3", "3 and up"],
  ["2", "2 and up"],
] as const;

/** The least stars and one tag, in a menu; picking one changes the page's address. */
export function FilterMenu({
  base,
  filters,
  tags,
  className,
}: {
  base: string;
  filters: TestimonialFilters;
  /** The project's tags. */
  tags: string[];
  className: string;
}) {
  const router = useRouter();
  const go = (change: Partial<TestimonialFilters>) =>
    router.push(testimonialsHref(base, { ...filters, page: undefined, ...change }), {
      scroll: false,
    });
  // A tag in the address that is no longer among the project's still shows as chosen.
  const options = filters.tag && !tags.includes(filters.tag) ? [filters.tag, ...tags] : tags;
  const n = (filters.rating === undefined ? 0 : 1) + (filters.tag === undefined ? 0 : 1);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={className}>
        <ListFilterIcon aria-hidden className="size-3.5" />
        Filter
        {n > 0 ? <span className="font-medium text-foreground tabular-nums">{n}</span> : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-96 w-48">
        <DropdownMenuRadioGroup
          value={String(filters.rating ?? "")}
          onValueChange={(v: string) => go({ rating: v === "" ? undefined : Number(v) })}
        >
          <DropdownMenuLabel>Stars</DropdownMenuLabel>
          {STARS.map(([value, label]) => (
            <DropdownMenuRadioItem key={value} value={value}>
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {options.length > 0 ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuRadioGroup
              value={filters.tag ?? ""}
              onValueChange={(v: string) => go({ tag: v === "" ? undefined : v })}
            >
              <DropdownMenuLabel>Tag</DropdownMenuLabel>
              <DropdownMenuRadioItem value="">Any</DropdownMenuRadioItem>
              {options.map((t) => (
                <DropdownMenuRadioItem key={t} value={t}>
                  <span className="truncate">{t}</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
