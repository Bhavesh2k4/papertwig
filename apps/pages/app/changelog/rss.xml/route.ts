import { changelogFeed } from "@/lib/changelog.ts";
import { pagesSite } from "@/lib/server.ts";
import { loadRequestBoard, loadRequestChangelog } from "../../feedback/board-data";

// GET /changelog/rss.xml: the board's newest 20 changelog posts as RSS (Phase 7 slice 6),
// from the same KV copy as the page, with links on the host it was asked for. A closed or
// locked board has no feed.
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const board = await loadRequestBoard();
  if (!board || board.snapshot.state === "locked") {
    return new Response("Not found", { status: 404, headers: { "content-type": "text/plain" } });
  }
  const posts = await loadRequestChangelog(board.projectSlug);
  const origin = `${pagesSite().protocol}//${board.host}`;
  return new Response(changelogFeed(posts, board.snapshot.projectName, origin), {
    headers: {
      "content-type": "application/rss+xml; charset=utf-8",
      "cache-control": "public, max-age=300",
    },
  });
}
