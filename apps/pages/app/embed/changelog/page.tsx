import { changelogPage, postTag, TAG_LABELS } from "@papertwig/core/changelog";
import { Posts, TagFilter, WORD } from "../../changelog/post-parts";
import { loadRequestChangelog } from "../../feedback/board-data";
import { BoardNote, FRAME } from "../../feedback/board-frame";
import { BoardEmbed, embedMetadata, openBoard } from "../board-embed";

export const dynamic = "force-dynamic";
export const generateMetadata = () => embedMetadata("Changelog");

type Search = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Posts shown in full; "All updates" has the rest, so a site's page stays a sensible length. */
const EMBED_POSTS = 10;

// GET /embed/changelog: the newest posts in a customer's page (board-embed.tsx), by tag.
export default async function ChangelogEmbed({ searchParams }: Search) {
  const board = await openBoard();
  if (!board) return <BoardEmbed tab="Changelog" snapshot={null} />;
  const tag = postTag((await searchParams).tag);
  const all = await loadRequestChangelog(board.projectSlug);
  const posts = changelogPage(all, tag, undefined).posts.slice(0, EMBED_POSTS);
  return (
    <BoardEmbed tab="Changelog" snapshot={board.snapshot}>
      {all.length === 0 ? (
        <BoardNote>No updates yet. Check back soon.</BoardNote>
      ) : (
        <div className={FRAME}>
          <div className="border-b border-border px-5 sm:px-6">
            <TagFilter
              current={tag}
              href={(t) => (t ? `/embed/changelog?tag=${t}` : "/embed/changelog")}
            />
          </div>
          {posts.length === 0 && tag ? (
            <p className="px-5 py-12 text-center text-sm text-muted-foreground">
              No {TAG_LABELS[tag]} posts yet.
            </p>
          ) : (
            <Posts posts={posts} />
          )}
          <div className="border-t border-border px-5 sm:px-6">
            <a href="/changelog" className={WORD}>
              All updates
            </a>
          </div>
        </div>
      )}
    </BoardEmbed>
  );
}
