import { type ChangelogPost, POST_TAGS, type PostTag, TAG_LABELS } from "@papertwig/core/changelog";
import { PostBody } from "@papertwig/ui/post-body";
import type { ReactNode } from "react";
import { boardDate } from "../feedback/board-data";
import { BOARD_LINK } from "../feedback/board-frame";
import { CHIP } from "../feedback/status-badge";

// What the changelog's list, a post's own page and a site's embed (`/embed/changelog`) share.

export const WORD =
  "inline-flex min-h-12 items-center rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:font-semibold aria-[current=page]:text-foreground";

/** A post's date and tags. */
export function PostMeta({ post }: { post: ChangelogPost }) {
  return (
    <p className="flex flex-wrap items-center gap-2 text-[0.8125rem] text-muted-foreground">
      <time dateTime={post.publishedAt}>{boardDate.format(new Date(post.publishedAt))}</time>
      {post.tags.map((t) => (
        <span key={t} className={CHIP} data-testid="post-tag">
          {TAG_LABELS[t]}
        </span>
      ))}
    </p>
  );
}

/** A post: its date and tags at the left of its words, or over them on a narrow page. */
export function PostRow({
  post,
  labelledBy,
  children,
}: {
  post: ChangelogPost;
  labelledBy: string;
  children: ReactNode;
}) {
  return (
    <article
      aria-labelledby={labelledBy}
      className="grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-2 p-5 sm:p-6 md:grid-cols-[216px_minmax(0,1fr)]"
      data-testid="changelog-post"
    >
      <div className="md:pt-1">
        <PostMeta post={post} />
      </div>
      <div className="grid max-w-[70ch] grid-cols-[minmax(0,1fr)] gap-2">{children}</div>
    </article>
  );
}

export function Posts({ posts }: { posts: ChangelogPost[] }) {
  return (
    <div className="divide-y divide-border">
      {posts.map((p) => (
        <PostRow key={p.id} post={p} labelledBy={`post-${p.id}`}>
          <h2
            id={`post-${p.id}`}
            className="text-xl leading-snug font-semibold tracking-[-0.01em] text-pretty break-words"
          >
            <a href={`/changelog/${p.slug}`} className={BOARD_LINK}>
              {p.title}
            </a>
          </h2>
          <PostBody html={p.html} />
        </PostRow>
      ))}
    </div>
  );
}

export function TagFilter({
  current,
  href,
}: {
  current: PostTag | undefined;
  href: (tag: PostTag | undefined) => string;
}) {
  return (
    <nav aria-label="Filter by tag" className="flex gap-4 sm:gap-5">
      {([undefined, ...POST_TAGS] as const).map((t) => (
        <a
          key={t ?? "all"}
          href={href(t)}
          target="_self"
          aria-current={t === current ? "page" : undefined}
          className={WORD}
        >
          {t ? TAG_LABELS[t] : "All"}
        </a>
      ))}
    </nav>
  );
}
