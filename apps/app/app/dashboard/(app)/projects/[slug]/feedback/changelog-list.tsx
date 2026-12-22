import { TAG_LABELS } from "@papertwig/core/changelog";
import type { OwnerPost } from "@papertwig/db/changelog";
import { Badge } from "@papertwig/ui/components/badge";
import { buttonVariants } from "@papertwig/ui/components/button";
import { PlusIcon } from "lucide-react";
import Link from "next/link";

// The Changelog tab's list (Phase 7 slice 6): drafts first, then published posts newest
// first, each opening its editor.

const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function ChangelogList({
  base,
  posts,
  changelogUrl,
}: {
  base: string;
  posts: OwnerPost[];
  changelogUrl: string;
}) {
  return (
    <section aria-label="Changelog" className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Posts about what changed, at{" "}
          <span className="font-mono text-[0.8125rem] break-all text-foreground">
            {changelogUrl}
          </span>
          .
        </p>
        <Link href={`${base}/changelog/new`} className={buttonVariants({ size: "sm" })}>
          <PlusIcon aria-hidden />
          New post
        </Link>
      </div>
      {posts.length === 0 ? (
        <p className="rounded-xl border border-border bg-card px-[18px] py-8 text-center text-sm text-muted-foreground">
          No posts yet. Write one when something ships, and the people who asked can read it.
        </p>
      ) : (
        <ul
          className="divide-y divide-divider overflow-hidden rounded-xl border border-border bg-card"
          data-testid="owner-posts"
        >
          {posts.map((p) => (
            <li key={p.id} className="grid gap-1.5 px-[18px] py-4">
              <h3 className="font-semibold break-words">
                <Link
                  href={`${base}/changelog/${p.id}`}
                  className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {p.title}
                </Link>
              </h3>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-subtle-foreground">
                <Badge variant={p.status === "published" ? "tool" : "secondary"}>
                  {p.status === "published" ? "Published" : "Draft"}
                </Badge>
                {p.publishedAt && p.status === "published" ? (
                  <time dateTime={p.publishedAt.toISOString()}>{date.format(p.publishedAt)}</time>
                ) : (
                  <span>
                    Edited{" "}
                    <time dateTime={p.updatedAt.toISOString()}>{date.format(p.updatedAt)}</time>
                  </span>
                )}
                {p.tags.map((t) => (
                  <span key={t}>{TAG_LABELS[t]}</span>
                ))}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
