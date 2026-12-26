import { LAUNCHER_POSTS, launcherIdeas, postExcerpt } from "@papertwig/core/launcher";
import { boardStyle } from "@papertwig/ui/board-page";
import { MadeWith } from "@papertwig/ui/form";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { badgeLink } from "@/lib/server.ts";
import { PostMeta } from "../../changelog/post-parts";
import { loadRequestBoard, loadRequestChangelog } from "../../feedback/board-data";
import { BOARD_LINK, FRAME } from "../../feedback/board-frame";
import { StatusBadge } from "../../feedback/status-badge";
import { EmbedFrame } from "../[formSlug]/embed-frame";

export const dynamic = "force-dynamic";

// GET /embed/feedback: the feedback launcher's drawer (Phase 7 slice 9), in the iframe the
// embed loader (apps/widget) opens from its "What's new" button on a customer's site. The
// latest changelog posts and the top open, planned and in-progress ideas, from the board's
// KV copies (board-data.ts), so opening it queries no database. Read-only: every link opens
// the board in a new tab. Any site may frame it (proxy.ts). Nothing while the board is closed
// or locked. Not in search results. `feedback` is a reserved form slug, so no form has
// this address.

export async function generateMetadata(): Promise<Metadata> {
  const board = await loadRequestBoard();
  return {
    title: board ? `What's new · ${board.snapshot.projectName}` : "Page not found",
    robots: { index: false },
  };
}

const LINK =
  "rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring";
const TITLE_LINK = `${BOARD_LINK} text-sm font-semibold break-words`;
const HEADING = "text-[0.9375rem] font-semibold";
const NOTHING = "px-4 py-6 text-center text-sm text-muted-foreground";
const BUTTON =
  "inline-flex min-h-11 items-center justify-center rounded-sm px-4 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
const NEW_TAB = { target: "_blank", rel: "noopener" } as const;

export default async function LauncherPage() {
  const board = await loadRequestBoard();
  if (!board || board.snapshot.state === "locked") notFound();
  const { snapshot } = board;
  const posts = (await loadRequestChangelog(board.projectSlug)).slice(0, LAUNCHER_POSTS);
  const ideas = launcherIdeas(snapshot.ideas);

  return (
    <main
      style={boardStyle(snapshot.page)}
      className="board-look flex min-h-dvh flex-col bg-background text-foreground"
    >
      <EmbedFrame />
      <div className="grid flex-1 content-start gap-8 px-5 py-6">
        {/* Room on the right for the loader's close button. */}
        <header className="grid gap-0.5 pr-10">
          <p className="text-sm break-words text-muted-foreground">{snapshot.projectName}</p>
          <h1 className="text-2xl leading-tight font-semibold tracking-[-0.02em]">What's new</h1>
        </header>

        <section aria-labelledby="launcher-posts" className="grid gap-3">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="launcher-posts" className={HEADING}>
              Latest updates
            </h2>
            {posts.length > 0 ? (
              <a href="/changelog" className={`${LINK} text-sm`} {...NEW_TAB}>
                All updates
              </a>
            ) : null}
          </div>
          {posts.length === 0 ? (
            <p className={`${FRAME} ${NOTHING}`}>No updates yet. Check back soon.</p>
          ) : (
            <ul className={`${FRAME} divide-y divide-divider`}>
              {posts.map((p) => (
                <li key={p.id} className="grid gap-1 p-4" data-testid="launcher-post">
                  <a href={`/changelog/${p.slug}`} className={TITLE_LINK} {...NEW_TAB}>
                    {p.title}
                  </a>
                  <PostMeta post={p} />
                  <p className="text-sm text-muted-foreground break-words">{postExcerpt(p.html)}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="launcher-ideas" className="grid gap-3">
          <h2 id="launcher-ideas" className={HEADING}>
            Top ideas
          </h2>
          {ideas.length === 0 ? (
            <p className={`${FRAME} ${NOTHING}`}>No ideas yet. Yours can be the first.</p>
          ) : (
            <ul className={`${FRAME} divide-y divide-divider`}>
              {ideas.map((i) => (
                <li
                  key={i.id}
                  className="flex items-start justify-between gap-3 p-4"
                  data-testid="launcher-idea"
                >
                  <div className="grid min-w-0 gap-1">
                    <a href={`/feedback/${i.id}`} className={TITLE_LINK} {...NEW_TAB}>
                      {i.title}
                    </a>
                    {i.status === "open" ? null : (
                      <div>
                        <StatusBadge status={i.status} />
                      </div>
                    )}
                  </div>
                  <p className="shrink-0 text-sm text-muted-foreground tabular-nums">
                    {i.votes} {i.votes === 1 ? "vote" : "votes"}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-3">
            <a
              href="/feedback"
              className={`${BUTTON} bg-primary text-primary-foreground`}
              {...NEW_TAB}
            >
              Suggest an idea
            </a>
            <a href="/feedback" className={`${BUTTON} border border-border`} {...NEW_TAB}>
              See all ideas
            </a>
          </div>
        </section>
      </div>
      {snapshot.badge ? (
        <div className="px-5 pb-4">
          <MadeWith href={badgeLink()} />
        </div>
      ) : null}
    </main>
  );
}
