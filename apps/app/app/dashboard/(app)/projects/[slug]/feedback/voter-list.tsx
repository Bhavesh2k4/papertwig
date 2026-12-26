import { SEARCH_MAX } from "@papertwig/core/inbox";
import { type IdeaVoters, VOTERS_PAGE } from "@papertwig/db/idea-owner";
import { SearchIcon } from "lucide-react";
import Link from "next/link";
import { LocalTime } from "../../../../local-time";
import { Pager } from "../../../../pager";

/** Who voted for an idea, a page at a time; the search is a plain GET form. */
export function VoterList({ list, q, href }: { list: IdeaVoters; q: string; href: string }) {
  if (list.all === 0) {
    return <p className="px-6 py-6 text-sm text-muted-foreground">No votes yet.</p>;
  }
  const pageHref = (n: number | undefined) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (n) p.set("page", String(n));
    return `${href}${p.size ? `?${p}` : ""}#voters-heading`;
  };
  return (
    <>
      {list.all > VOTERS_PAGE || q ? (
        <search>
          <form action={`${href}#voters-heading`} className="relative border-b border-divider">
            <label htmlFor="voter-search" className="sr-only">
              Find a voter
            </label>
            <SearchIcon
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-6 size-3.5 -translate-y-1/2 text-subtle-foreground"
            />
            <input
              key={q}
              id="voter-search"
              name="q"
              type="search"
              defaultValue={q}
              maxLength={SEARCH_MAX}
              placeholder="Find a name or email"
              className="h-11 w-full bg-transparent pr-3 pl-11.5 text-sm outline-none placeholder:text-subtle-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            />
          </form>
        </search>
      ) : null}
      {list.voters.length === 0 ? (
        <p className="px-6 py-6 text-sm text-muted-foreground">
          No one matches “{q}”.{" "}
          <Link
            href={`${href}#voters-heading`}
            className="font-medium text-foreground underline underline-offset-4"
          >
            Show everyone
          </Link>
        </p>
      ) : (
        <ul className="divide-y divide-divider" data-testid="idea-voters">
          {list.voters.map((v) => (
            <li key={v.id} className="flex items-baseline gap-3 px-6 py-2">
              <span className="grid min-w-0 flex-1 text-sm">
                <span className="truncate font-medium">{v.name ?? "No name"}</span>
                <span className="truncate text-[0.8125rem] text-muted-foreground" title={v.email}>
                  {v.email}
                </span>
              </span>
              <span className="shrink-0 text-[0.8125rem] text-muted-foreground">
                {v.confirmed ? <LocalTime at={v.votedAt} show="day" /> : "Not confirmed"}
              </span>
            </li>
          ))}
        </ul>
      )}
      {list.matched > VOTERS_PAGE ? (
        <div className="border-t border-divider px-6 py-2.5">
          <Pager page={list.page} size={VOTERS_PAGE} matched={list.matched} href={pageHref} />
        </div>
      ) : null}
    </>
  );
}
