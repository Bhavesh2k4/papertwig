import { type IdeaFilters, ideasHref } from "@papertwig/core/idea-board";
import { SEARCH_MAX } from "@papertwig/core/inbox";
import { cn } from "@papertwig/ui/lib/utils";
import { SearchIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { TagMenu } from "./tag-menu";

const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";
const CELL =
  "inline-flex h-10 shrink-0 items-center gap-1 px-3 text-[0.8125rem] text-muted-foreground hover:text-foreground";

/** One tag, and the search (a plain GET form, so it works before any script loads). */
export function IdeaSearch({
  base,
  filters,
  tags,
}: {
  base: string;
  filters: IdeaFilters;
  tags: { id: string; name: string }[];
}) {
  const { show, q, tag } = filters;
  const kept = { show: show === "public" ? undefined : show, tag };
  return (
    <>
      {tags.length > 0 ? (
        <TagMenu base={base} filters={filters} tags={tags} className={cn(CELL, FOCUS)} />
      ) : null}
      <search className="min-w-0 max-md:grow">
        <form action={base} key={ideasHref(base, filters)} className="relative h-10">
          {Object.entries(kept).map(([name, value]) =>
            value === undefined ? null : (
              <input key={name} type="hidden" name={name} value={value} />
            ),
          )}
          <label htmlFor="idea-search" className="sr-only">
            Find an idea
          </label>
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-subtle-foreground"
          />
          <input
            id="idea-search"
            name="q"
            type="search"
            defaultValue={q}
            maxLength={SEARCH_MAX}
            placeholder="Find an idea"
            className={cn(
              "h-full w-full bg-transparent pr-3 pl-8.5 text-[0.8125rem] placeholder:text-subtle-foreground md:w-44 [&::-webkit-search-cancel-button]:appearance-none",
              FOCUS,
            )}
          />
        </form>
      </search>
      {q !== "" || tag !== undefined ? (
        <Link
          href={ideasHref(base, { show, q: "" })}
          aria-label="Clear the search and tag"
          className={cn(CELL, FOCUS)}
        >
          <XIcon aria-hidden className="size-3.5" />
        </Link>
      ) : null}
    </>
  );
}
