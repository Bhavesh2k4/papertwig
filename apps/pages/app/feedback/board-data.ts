import { pagesHost } from "@papertwig/core/pages-url";
import { readBoardOfSlug } from "@papertwig/db/board-build";
import { queueChangelogRebuild, readChangelogOfSlug } from "@papertwig/db/changelog-copy";
import { queueBoardRebuild } from "@papertwig/db/public-board";
import { queueCommentsRebuild, readIdeaCommentsOfSlug } from "@papertwig/db/public-comment";
import { log } from "@papertwig/platform/log";
import { readBoard, readChangelog, readIdeaComments } from "@papertwig/platform/snapshots";
import { headers } from "next/headers";
import { cache } from "react";
import { loadBoard } from "@/lib/board.ts";
import { challengeUrl } from "@/lib/challenge.ts";
import { loadChangelog } from "@/lib/changelog.ts";
import { isCustomHost } from "@/lib/host.ts";
import { loadIdeaComments } from "@/lib/idea-comments.ts";
import { enqueue, outboxKey, pagesSite, snapshots, withPagesDb } from "@/lib/server.ts";

// The board's pages' data (Phase 7): the board for this request's host from its KV copy
// (lib/board.ts), once per request, an idea's comments (slice 4, lib/idea-comments.ts) and
// the changelog (slice 6, lib/changelog.ts).
// A failed rebuild is logged and the page still shows; the next view tries again.

async function enqueueAll(ids: string[]): Promise<void> {
  for (const id of ids) await enqueue(id);
}

function warn(event: string, err: unknown): void {
  log.warn(event, { error: err instanceof Error ? err.name : "unknown" });
}

export const loadRequestBoard = cache(async () => {
  const host = (await headers()).get("host");
  const board = await loadBoard(pagesSite(), host, {
    readFromKv: (slug) => readBoard(snapshots(), slug),
    readFromDb: (slug) => withPagesDb((db) => readBoardOfSlug(db, slug)),
    rebuild: async (boardId) => {
      try {
        const key = await outboxKey();
        await enqueueAll(await withPagesDb((db) => queueBoardRebuild(db, key, boardId)));
      } catch (err) {
        warn("board.rebuild", err);
      }
    },
  });
  return board && board.snapshot.state !== "off" ? { ...board, host: host ?? "" } : null;
});

export type RequestBoard = NonNullable<Awaited<ReturnType<typeof loadRequestBoard>>>;

/** On a custom domain Turnstile runs in a frame from the project's pages host. */
export function turnstileFrameFor(board: RequestBoard): string | undefined {
  const site = pagesSite();
  return isCustomHost(site, board.host)
    ? challengeUrl(
        `${site.protocol}//${pagesHost(site, board.projectSlug)}`,
        board.host.toLowerCase(),
        null,
      )
    : undefined;
}

export function loadComments(
  projectSlug: string,
  idea: { id: string; comments?: number | undefined },
) {
  return loadIdeaComments(projectSlug, idea, {
    readFromKv: (slug, ideaId) => readIdeaComments(snapshots(), slug, ideaId),
    readFromDb: (slug, ideaId) => withPagesDb((db) => readIdeaCommentsOfSlug(db, slug, ideaId)),
    rebuild: async (found, ideaId) => {
      try {
        const key = await outboxKey();
        await enqueueAll(await withPagesDb((db) => queueCommentsRebuild(db, key, found, ideaId)));
      } catch (err) {
        warn("comments.rebuild", err);
      }
    },
  });
}

/** The board's published changelog posts, newest first, once per request. */
export const loadRequestChangelog = cache((projectSlug: string) =>
  loadChangelog(projectSlug, {
    readFromKv: (slug) => readChangelog(snapshots(), slug),
    readFromDb: (slug) => withPagesDb((db) => readChangelogOfSlug(db, slug)),
    rebuild: async (found) => {
      try {
        const key = await outboxKey();
        await enqueueAll(await withPagesDb((db) => queueChangelogRebuild(db, key, found)));
      } catch (err) {
        warn("changelog.rebuild", err);
      }
    },
  }),
);

/** Dates on the board's pages, formatted on the server in UTC. */
export const boardDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
