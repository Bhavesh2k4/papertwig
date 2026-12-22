import { type ChangelogPost, TAG_LABELS } from "@papertwig/core/changelog";
import { boardDate } from "../feedback/board-data";

// A changelog post's date and tags (Phase 7 slice 6), on the list and on its own page.

export function PostMeta({ post }: { post: ChangelogPost }) {
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      <time dateTime={post.publishedAt}>{boardDate.format(new Date(post.publishedAt))}</time>
      {post.tags.map((t) => (
        <span
          key={t}
          className="inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-foreground"
          data-testid="post-tag"
        >
          {TAG_LABELS[t]}
        </span>
      ))}
    </p>
  );
}
