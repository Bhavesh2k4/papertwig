import { type PostTag, TAG_LABELS } from "@papertwig/core/changelog";
import { plainWords } from "@papertwig/core/post-text";
import type { PostRow } from "@papertwig/db/changelog-dashboard";
import { LightbulbIcon } from "lucide-react";
import Link from "next/link";
import { LocalTime } from "../../../../local-time";

/** The Changelog tab's posts: drafts, then by the day they were published. */
export function ChangelogList({ base, posts }: { base: string; posts: PostRow[] }) {
  return (
    <ul
      className="divide-y divide-divider overflow-hidden rounded-sm border border-border bg-card"
      data-testid="owner-posts"
    >
      {posts.map((p) => (
        <li
          key={p.id}
          className="relative grid gap-x-6 gap-y-1 px-[18px] py-4 hover:bg-muted/40 sm:grid-cols-[6rem_minmax(0,1fr)]"
        >
          <p className="pt-0.5 text-[0.8125rem] text-muted-foreground">
            {p.status === "published" && p.publishedAt ? (
              <LocalTime at={p.publishedAt} show="day" />
            ) : (
              <DraftMark />
            )}
          </p>
          <div className="grid min-w-0 gap-1">
            <h3 className="text-[0.9375rem] font-semibold break-words">
              <Link
                href={`${base}/changelog/${p.id}`}
                className="outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
              >
                {p.title}
              </Link>
            </h3>
            <p className="truncate text-sm text-muted-foreground">{plainWords(p.body)}</p>
            {p.tags.length > 0 || p.ideas > 0 ? (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-muted-foreground">
                {p.tags.length > 0 ? (
                  <span className="flex gap-1.5">
                    <Tags tags={p.tags} />
                  </span>
                ) : null}
                {p.ideas > 0 ? (
                  <span className="inline-flex items-center gap-1">
                    <LightbulbIcon aria-hidden className="size-3.5" />
                    {p.ideas} {p.ideas === 1 ? "idea" : "ideas"}
                    {p.status === "published" ? " shipped" : ""}
                  </span>
                ) : null}
              </p>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Tags({ tags }: { tags: PostTag[] }) {
  return tags.map((t) => (
    <span key={t} className="rounded-sm bg-muted px-1.5 py-0.5 text-xs text-foreground">
      {TAG_LABELS[t]}
    </span>
  ));
}

export function DraftMark() {
  return (
    <span className="rounded-sm border border-dashed border-input px-1.5 py-0.5 text-xs text-foreground">
      Draft
    </span>
  );
}
