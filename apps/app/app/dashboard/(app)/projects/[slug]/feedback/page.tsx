import { canManageWorkspace, pagesHost } from "@papertwig/core";
import { type BoardPage, NO_BLOCKS, shownBoardPage } from "@papertwig/core/board-page";
import { BoardIdeaStatus, ROADMAP_COLUMNS } from "@papertwig/core/feedback";
import { ideasHref, parseIdeaFilters } from "@papertwig/core/idea-board";
import { ideaIndex, similarIdeas } from "@papertwig/core/idea-search";
import { LAUNCHER_POSTS, launcherIdeas } from "@papertwig/core/launcher";
import { boardPage } from "@papertwig/db/board-page";
import { listPosts } from "@papertwig/db/changelog";
import { listPostPage, POSTS_PAGE } from "@papertwig/db/changelog-dashboard";
import { getBoard, ideaCounts, listIdeas, type OwnerIdea } from "@papertwig/db/feedback";
import { countTagIdeas, IDEAS_PAGE, listIdeaColumns, listIdeaPage } from "@papertwig/db/idea-board";
import { buttonVariants } from "@papertwig/ui/components/button";
import { PlantMark } from "@papertwig/ui/marks";
import { ExternalLinkIcon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { pagesSite } from "@/lib/server.ts";
import { projectHref } from "../../../../nav";
import { PageFrame } from "../../../../page-frame";
import { Pager } from "../../../../pager";
import { withProject } from "../../../../project-context";
import { AddIdea } from "./add-idea-form";
import { BoardPageEditor } from "./board-page-editor";
import type { PreviewIdea } from "./board-picture";
import { FeedbackSettings } from "./board-settings";
import { ChangelogList } from "./changelog-list";
import { Collect } from "./collect";
import { OpenBoardForm } from "./feedback-forms";
import { FeedbackNav } from "./feedback-nav";
import { IdeaBoard } from "./idea-board";
import type { CardIdea } from "./idea-card";
import { IdeaRows } from "./idea-rows";
import { IdeaSearch } from "./idea-search";

export const metadata: Metadata = { title: "Acorn Feedback" };
export const dynamic = "force-dynamic";

// One project's feedback board (Acorn Feedback): before it is opened, an empty state that
// opens it. Then Ideas (the board as four columns, and the declined ones), Waiting (what
// waits for approval), Collect (the board's switches, link and embeds), Changelog and Settings. Owner and members alike.

const TABS = ["collect", "page", "changelog", "settings"] as const;
const LINK =
  "rounded-sm underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring";
/** As much of an idea's details as its card can use. */
const CARD_DETAILS = 160;

type Loaded = {
  columns?: Awaited<ReturnType<typeof listIdeaColumns>>;
  list?: Awaited<ReturnType<typeof listIdeaPage>>;
  /** Ideas on the board, for the hints under waiting ones and Collect's preview. */
  onBoard?: OwnerIdea[];
  posts?: Awaited<ReturnType<typeof listPosts>>;
  /** The blocks around the board, for Page and Collect's preview. */
  page?: BoardPage | null;
  tagIdeas?: Awaited<ReturnType<typeof countTagIdeas>>;
  changelog?: Awaited<ReturnType<typeof listPostPage>>;
};

export default async function FeedbackPage({
  params: route,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await route;
  const query = await searchParams;
  const tab = TABS.find((t) => t === query.tab) ?? "ideas";
  const filters = parseIdeaFilters(query);
  const { show } = filters;
  const { project, board, counts, plan, owner, loaded } = await withProject(
    slug,
    async ({ db, workspace, project }) => {
      const board = await getBoard(workspace.id, db, project.id);
      const read = async (): Promise<Loaded> => {
        if (!board) return {};
        if (tab === "settings") {
          return { tagIdeas: await countTagIdeas(workspace.id, db, project.id) };
        }
        if (tab === "page") {
          return {
            onBoard: await listIdeas(workspace.id, db, project.id, "public"),
            page: await boardPage(workspace.id, db, project.id),
          };
        }
        if (tab === "collect") {
          return {
            onBoard: await listIdeas(workspace.id, db, project.id, "public"),
            page: await boardPage(workspace.id, db, project.id),
            posts: await listPosts(workspace.id, db, project.id),
          };
        }
        if (tab === "changelog") {
          return { changelog: await listPostPage(workspace.id, db, project.id, filters.page) };
        }
        if (show === "public") {
          return { columns: await listIdeaColumns(workspace.id, db, project.id, filters) };
        }
        return {
          list: await listIdeaPage(workspace.id, db, project.id, show, filters),
          onBoard:
            show === "pending" ? await listIdeas(workspace.id, db, project.id, "public") : [],
        };
      };
      return {
        project,
        board,
        plan: workspace.plan,
        owner: canManageWorkspace(workspace.role),
        counts: await ideaCounts(workspace.id, db, project.id),
        loaded: await read(),
      };
    },
  );
  const site = pagesSite();
  const host = pagesHost(site, project.slug);
  const boardUrl = `${site.protocol}//${host}/feedback`;
  const base = projectHref(project.slug, "/feedback");
  // The search form sends its field even when empty: the clean address says the same.
  if (tab === "ideas" && query.q === "") redirect(ideasHref(base, filters));
  if (!board) return <NotOpened projectId={project.id} host={host} />;

  const { columns, list, onBoard = [], posts = [], changelog, tagIdeas = {} } = loaded;
  const page = loaded.page ?? NO_BLOCKS;
  const filtered = filters.q !== "" || filters.tag !== undefined;
  return (
    <PageFrame
      actions={
        <>
          {board.enabled && tab === "changelog" ? (
            <View href={`${site.protocol}//${host}/changelog`} label="View changelog" />
          ) : board.enabled && tab !== "collect" ? (
            <View href={boardUrl} label="View board" />
          ) : null}
          {tab === "ideas" ? (
            <AddIdea projectId={project.id} categories={board.categories} />
          ) : null}
          {tab === "changelog" ? (
            <Link href={`${base}/changelog/new`} className={buttonVariants({ size: "sm" })}>
              <PlusIcon aria-hidden strokeWidth={2.2} /> New post
            </Link>
          ) : null}
        </>
      }
    >
      <div data-tool="feedback" className="grid grid-cols-[minmax(0,1fr)] gap-5">
        <FeedbackNav
          base={base}
          counts={counts}
          current={tab !== "ideas" ? tab : show === "pending" ? "waiting" : "ideas"}
        >
          {tab === "ideas" ? (
            <IdeaSearch base={base} filters={filters} tags={board.categories} />
          ) : null}
        </FeedbackNav>

        {!board.enabled && tab !== "collect" ? (
          <p
            role="status"
            className="rounded-sm border border-border bg-card px-[18px] py-3 text-sm text-muted-foreground"
          >
            The board is closed: its page is not found. Turn it on in{" "}
            <Link href={`${base}?tab=collect`} className={LINK}>
              Collect
            </Link>
            .
          </p>
        ) : null}

        {tab === "collect" ? (
          <Collect
            projectId={project.id}
            projectName={project.name}
            boardUrl={boardUrl}
            enabled={board.enabled}
            allowNewIdeas={board.allowNewIdeas}
            ideas={topIdeas(onBoard)}
            moving={movingIdeas(onBoard)}
            page={shownBoardPage({ ...page, files: {} }, plan)}
            posts={posts
              .filter((p) => p.status === "published")
              .slice(0, LAUNCHER_POSTS)
              .map((p) => ({ id: p.id, title: p.title }))}
          />
        ) : tab === "page" ? (
          <BoardPageEditor
            projectId={project.id}
            projectName={project.name}
            boardUrl={boardUrl}
            allowNewIdeas={board.allowNewIdeas}
            ideas={topIdeas(onBoard)}
            page={page}
            plan={plan}
            owner={owner}
          />
        ) : tab === "settings" ? (
          <FeedbackSettings
            projectId={project.id}
            board={board}
            tagIdeas={tagIdeas}
            plan={plan}
            owner={owner}
          />
        ) : null}

        {changelog && changelog.posts.length > 0 ? (
          <>
            <ChangelogList base={base} posts={changelog.posts} />
            <Pager
              page={changelog.page}
              size={POSTS_PAGE}
              matched={changelog.matched}
              href={(page) => `${base}?tab=changelog${page ? `&page=${page}` : ""}`}
            />
          </>
        ) : changelog ? (
          <Empty>No posts yet. Write one when something ships.</Empty>
        ) : null}

        {tab === "ideas" && show === "declined" ? (
          <p className="text-[0.8125rem] text-muted-foreground">
            Declined ideas.{" "}
            <Link href={base} className={LINK}>
              Back to the board
            </Link>
          </p>
        ) : null}

        {columns && columns.ideas.length > 0 ? (
          <IdeaBoard
            projectId={project.id}
            base={base}
            filters={filters}
            ideas={columns.ideas.flatMap(toCard)}
            totals={columns.totals}
          />
        ) : columns ? (
          <Empty>
            {filtered ? "No ideas match." : <NoneOnBoard base={base} waiting={counts.pending} />}
          </Empty>
        ) : null}

        {list && list.ideas.length > 0 ? (
          <>
            <IdeaRows
              projectId={project.id}
              projectName={project.name}
              base={base}
              filters={filters}
              ideas={list.ideas}
              like={lookAlikes(list.ideas, onBoard)}
            />
            <Pager
              page={list.page}
              size={IDEAS_PAGE}
              matched={list.matched}
              href={(page) => ideasHref(base, { ...filters, page })}
            />
          </>
        ) : list ? (
          <Empty>
            {filtered
              ? "No ideas match."
              : show === "pending"
                ? "Nothing waiting."
                : "Nothing declined."}
          </Empty>
        ) : null}

        {tab === "ideas" && show === "public" && counts.declined > 0 ? (
          <p className="text-[0.8125rem] text-muted-foreground">
            <Link href={`${base}?show=declined`} className={LINK}>
              {counts.declined.toLocaleString("en-US")} declined
            </Link>
          </p>
        ) : null}
      </div>
    </PageFrame>
  );
}

function NotOpened({ projectId, host }: { projectId: string; host: string }) {
  return (
    <PageFrame>
      <div data-tool="feedback" className="mt-12 flex flex-col items-center text-center">
        <PlantMark plant="acorn" size={128} />
        <h2 className="mt-5 font-display text-2xl font-extrabold tracking-[-0.03em]">
          No feedback board yet
        </h2>
        <p className="mt-2 max-w-sm text-sm text-pretty text-muted-foreground">
          Open a board where people suggest ideas, at{" "}
          <span className="font-mono text-[0.8125rem] text-foreground">{host}/feedback</span>. New
          ideas wait for your approval.
        </p>
        <OpenBoardForm projectId={projectId} label="Open feedback board" />
      </div>
    </PageFrame>
  );
}

function View({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      className={buttonVariants({ variant: "outline", size: "sm" })}
    >
      <ExternalLinkIcon aria-hidden />
      <span className="max-sm:sr-only">{label}</span>
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-sm border border-border bg-card px-[18px] py-14 text-center text-sm text-muted-foreground">
      {children}
    </p>
  );
}

function NoneOnBoard({ base, waiting }: { base: string; waiting: number }) {
  return (
    <>
      No ideas on the board yet.{" "}
      {waiting > 0 ? (
        <Link href={`${base}?show=pending`} className={LINK}>
          {waiting.toLocaleString("en-US")} waiting for your approval
        </Link>
      ) : (
        "New ones wait for your approval first."
      )}
    </>
  );
}

/** What a card needs of an idea: never its author's address. */
function toCard(i: OwnerIdea): CardIdea[] {
  const status = BoardIdeaStatus.safeParse(i.status);
  if (!status.success) return [];
  return [
    {
      id: i.id,
      title: i.title,
      details: i.details.slice(0, CARD_DETAILS),
      status: status.data,
      votes: i.votes,
      comments: i.comments,
      reported: i.reported,
      tag: i.categoryId && i.categoryName ? { id: i.categoryId, name: i.categoryName } : null,
      movedAt: (i.statusChangedAt ?? i.createdAt).getTime(),
    },
  ];
}

/** The ideas at the top of the board, and in the button's drawer. */
function topIdeas(onBoard: OwnerIdea[]): PreviewIdea[] {
  return launcherIdeas(onBoard.map((i) => ({ ...i, createdAt: i.createdAt.toISOString() }))).map(
    ({ id, title, status, votes }) => ({ id, title, status, votes }),
  );
}

/** Two of each roadmap column, by votes, for Collect's picture. */
function movingIdeas(onBoard: OwnerIdea[]): PreviewIdea[] {
  const byVotes = onBoard.toSorted((a, b) => b.votes - a.votes);
  return ROADMAP_COLUMNS.flatMap((column) =>
    byVotes
      .filter((i) => i.status === column)
      .slice(0, 2)
      .map(({ id, title, status, votes }) => ({ id, title, status, votes })),
  );
}

/**
 * For each waiting idea, the one on the board whose title is most like it (core
 * similarIdeas, as the public form uses). A hint only: merging is the owner's choice.
 */
function lookAlikes(waiting: OwnerIdea[], onBoard: OwnerIdea[]): Map<string, OwnerIdea> {
  const found = new Map<string, OwnerIdea>();
  if (onBoard.length === 0) return found;
  const index = ideaIndex(onBoard);
  for (const idea of waiting) {
    const [id] = similarIdeas(index, idea.title, { limit: 1 });
    const same = onBoard.find((i) => i.id === id);
    if (same) found.set(idea.id, same);
  }
  return found;
}
