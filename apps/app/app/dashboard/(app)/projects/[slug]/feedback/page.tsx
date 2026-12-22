import { canManageWorkspace, pagesHost } from "@papertwig/core";
import { STATUS_LABELS } from "@papertwig/core/feedback";
import { ideaIndex, similarIdeas } from "@papertwig/core/idea-search";
import type { PlanKey } from "@papertwig/core/plans";
import { listPosts } from "@papertwig/db/changelog";
import { getBoard, ideaCounts, listIdeas, type OwnerIdea } from "@papertwig/db/feedback";
import { Badge } from "@papertwig/ui/components/badge";
import { buttonVariants } from "@papertwig/ui/components/button";
import { cn } from "@papertwig/ui/lib/utils";
import { PlantMark } from "@papertwig/ui/marks";
import { ExternalLinkIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { pagesSite } from "@/lib/server.ts";
import { CopyButton } from "../../../../copy-button";
import { projectHref } from "../../../../nav";
import { PageFrame } from "../../../../page-frame";
import { withProject } from "../../../../project-context";
import { ChangelogList } from "./changelog-list";
import { CustomerIdeaForm } from "./customer-forms";
import { DigestSettings } from "./digest-settings";
import {
  AddCategoryForm,
  BoardSettingsForm,
  CategoryRow,
  IdeaDecision,
  OpenBoardForm,
} from "./feedback-forms";
import { MergeIntoButton } from "./idea-forms";
import { LauncherSettings } from "./launcher-settings";

export const metadata: Metadata = { title: "Acorn Feedback" };
export const dynamic = "force-dynamic";

// One project's feedback board (Acorn Feedback, Phase 7 slice 1a): before it is opened, an
// empty state that opens it; then Ideas (the approval queue, the board, declined) and
// Settings (open or closed, new ideas, categories). Owner and members alike. Slice 3: each
// idea opens its own page ([ideaId]); an idea can be added for a customer, and a waiting one
// merged into a likely duplicate. Slice 6: a Changelog tab lists the posts.

const TABS = [
  { key: "ideas", label: "Ideas" },
  { key: "changelog", label: "Changelog" },
  { key: "settings", label: "Settings" },
] as const;
type Tab = (typeof TABS)[number]["key"];

const GROUPS = [
  { key: "pending", label: "Waiting" },
  { key: "public", label: "On the board" },
  { key: "declined", label: "Declined" },
] as const;
type Group = (typeof GROUPS)[number]["key"];

const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const tabClass =
  "inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-[0.8125rem] font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10";

export default async function FeedbackPage({
  params: route,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await route;
  const params = await searchParams;
  const tab: Tab = TABS.find((t) => t.key === params.tab)?.key ?? "ideas";
  const group: Group = GROUPS.find((g) => g.key === params.show)?.key ?? "pending";
  const { project, board, ideas, counts, onBoard, posts, plan, owner } = await withProject(
    slug,
    async ({ db, workspace, project }) => {
      const board = await getBoard(workspace.id, db, project.id);
      const show = board && tab === "ideas";
      return {
        project,
        board,
        plan: workspace.plan,
        owner: canManageWorkspace(workspace.role),
        ideas: show ? await listIdeas(workspace.id, db, project.id, group) : [],
        counts: show ? await ideaCounts(workspace.id, db, project.id) : null,
        // The approval queue shows likely duplicates among the ideas already on the board.
        onBoard:
          show && group === "pending"
            ? await listIdeas(workspace.id, db, project.id, "public")
            : [],
        posts: board && tab === "changelog" ? await listPosts(workspace.id, db, project.id) : [],
      };
    },
  );
  const site = pagesSite();
  const host = pagesHost(site, project.slug);
  const boardUrl = `${site.protocol}//${host}/feedback`;
  const base = projectHref(project.slug, "/feedback");

  if (!board) {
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
          <OpenBoardForm projectId={project.id} label="Open feedback board" />
        </div>
      </PageFrame>
    );
  }

  const viewBoard = board.enabled ? (
    <a
      href={boardUrl}
      target="_blank"
      rel="noopener"
      className={buttonVariants({ variant: "outline", size: "sm" })}
    >
      <ExternalLinkIcon aria-hidden />
      <span className="max-sm:sr-only">View board</span>
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  ) : null;

  return (
    <PageFrame actions={viewBoard}>
      <div data-tool="feedback" className="grid gap-6">
        <nav
          aria-label="Feedback sections"
          className="flex gap-0.5 justify-self-start rounded-[9px] border border-border bg-card p-[3px]"
        >
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={t.key === "ideas" ? base : `${base}?tab=${t.key}`}
              aria-current={tab === t.key ? "page" : undefined}
              className={cn(tabClass, tab === t.key && "bg-muted font-semibold text-foreground")}
            >
              {t.label}
            </Link>
          ))}
        </nav>

        {!board.enabled ? (
          <p
            role="status"
            className="rounded-xl border border-border bg-card px-[18px] py-3 text-sm text-muted-foreground"
          >
            The board is closed: its page is not found. Open it again in Settings.
          </p>
        ) : null}

        {tab === "settings" ? (
          <Settings
            projectId={project.id}
            board={board}
            boardUrl={boardUrl}
            plan={plan}
            owner={owner}
          />
        ) : tab === "changelog" ? (
          <ChangelogList
            base={base}
            posts={posts}
            changelogUrl={`${site.protocol}//${host}/changelog`}
          />
        ) : (
          <section aria-label="Ideas" className="grid gap-4">
            <nav
              aria-label="Filter ideas"
              className="flex flex-wrap gap-0.5 justify-self-start rounded-[9px] border border-border bg-card p-[3px]"
            >
              {GROUPS.map((g) => (
                <Link
                  key={g.key}
                  href={g.key === "pending" ? base : `${base}?show=${g.key}`}
                  aria-current={group === g.key ? "page" : undefined}
                  className={cn(
                    tabClass,
                    group === g.key && "bg-muted font-semibold text-foreground",
                  )}
                >
                  {g.label}
                  <span className="font-medium text-subtle-foreground tabular-nums">
                    {counts?.[g.key] ?? 0}
                  </span>
                </Link>
              ))}
            </nav>
            <details className="group rounded-xl border border-border bg-card">
              <summary className="cursor-pointer rounded-xl px-[18px] py-3 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
                Add an idea for a customer
              </summary>
              <div className="border-t border-divider px-[18px] py-4">
                <CustomerIdeaForm projectId={project.id} categories={board.categories} />
              </div>
            </details>
            <IdeaList
              projectId={project.id}
              base={base}
              ideas={ideas}
              group={group}
              duplicates={likelyDuplicates(ideas, onBoard)}
            />
          </section>
        )}
      </div>
    </PageFrame>
  );
}

const EMPTY: Record<Group, string> = {
  pending: "Nothing waiting. New ideas from your board show here for you to approve.",
  public: "No ideas on the board yet. Approve one to show it there.",
  declined: "No declined ideas.",
};

/**
 * For each waiting idea, up to three ideas on the board with a similar title (core
 * similarIdeas, as the public form uses), so a duplicate can be declined.
 */
function likelyDuplicates(waiting: OwnerIdea[], onBoard: OwnerIdea[]): Map<string, OwnerIdea[]> {
  const found = new Map<string, OwnerIdea[]>();
  if (waiting.length === 0 || onBoard.length === 0) return found;
  const index = ideaIndex(onBoard);
  const byId = new Map(onBoard.map((i) => [i.id, i]));
  for (const idea of waiting) {
    const same = similarIdeas(index, idea.title).flatMap((id) => byId.get(id) ?? []);
    if (same.length > 0) found.set(idea.id, same);
  }
  return found;
}

function IdeaList({
  projectId,
  base,
  ideas,
  group,
  duplicates,
}: {
  projectId: string;
  base: string;
  ideas: OwnerIdea[];
  group: Group;
  duplicates: Map<string, OwnerIdea[]>;
}) {
  if (ideas.length === 0) {
    return (
      <p className="rounded-xl border border-border bg-card px-[18px] py-8 text-center text-sm text-muted-foreground">
        {EMPTY[group]}
      </p>
    );
  }
  return (
    <ul
      className="divide-y divide-divider overflow-hidden rounded-xl border border-border bg-card"
      data-testid="owner-ideas"
    >
      {ideas.map((i) => (
        <li key={i.id} className="grid gap-3 px-[18px] py-4 sm:grid-cols-[1fr_auto]">
          <div className="grid min-w-0 gap-1.5">
            <h3 className="font-semibold break-words">
              <Link
                href={`${base}/${i.id}`}
                className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              >
                {i.title}
              </Link>
            </h3>
            {i.mergedInto ? (
              <p className="text-[0.8125rem] text-muted-foreground" data-testid="merged-into">
                Merged into{" "}
                <Link href={`${base}/${i.mergedInto.id}`} className="underline underline-offset-4">
                  {i.mergedInto.title}
                </Link>
              </p>
            ) : null}
            {i.details ? (
              <p className="text-sm whitespace-pre-line break-words text-muted-foreground">
                {i.details}
              </p>
            ) : null}
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-subtle-foreground">
              {group === "public" && i.status !== "open" ? (
                <Badge variant="tool" data-testid="idea-status">
                  {STATUS_LABELS[i.status]}
                </Badge>
              ) : null}
              <span className="break-all">
                {i.authorName ?? "No name"}
                {i.authorEmail ? ` · ${i.authorEmail}` : ""}
              </span>
              <time dateTime={i.createdAt.toISOString()}>{date.format(i.createdAt)}</time>
              {i.categoryName ? <span>{i.categoryName}</span> : null}
              {group === "public" || i.votes > 0 ? (
                <span data-testid="idea-votes">
                  {i.votes} {i.votes === 1 ? "vote" : "votes"}
                </span>
              ) : null}
              {i.reported > 0 ? (
                <Link
                  href={`${base}/${i.id}#comments-heading`}
                  data-testid="idea-reported"
                  className="rounded-sm font-medium text-destructive underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {i.reported} {i.reported === 1 ? "comment" : "comments"} reported
                </Link>
              ) : null}
            </p>
            <Duplicates projectId={projectId} ideaId={i.id} ideas={duplicates.get(i.id) ?? []} />
          </div>
          {i.mergedInto ? null : (
            <IdeaDecision
              projectId={projectId}
              ideaId={i.id}
              title={i.title}
              approve={group !== "public"}
              decline={group !== "declined"}
            />
          )}
        </li>
      ))}
    </ul>
  );
}

function Settings({
  projectId,
  board,
  boardUrl,
  plan,
  owner,
}: {
  projectId: string;
  board: NonNullable<Awaited<ReturnType<typeof getBoard>>>;
  boardUrl: string;
  plan: PlanKey;
  owner: boolean;
}) {
  return (
    <div className="grid gap-6">
      <section
        aria-labelledby="board-heading"
        className="grid gap-4 rounded-xl border border-border bg-card p-[18px]"
      >
        <h2 id="board-heading" className="font-semibold">
          Board
        </h2>
        <p className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
          <span className="min-w-0 truncate font-mono text-[0.8125rem]">{boardUrl}</span>
          <CopyButton value={boardUrl} label="Copy link to the board" />
        </p>
        <BoardSettingsForm
          projectId={projectId}
          enabled={board.enabled}
          allowNewIdeas={board.allowNewIdeas}
        />
      </section>
      <LauncherSettings boardUrl={boardUrl} />
      <DigestSettings
        projectId={projectId}
        digest={board.digest}
        plan={plan}
        owner={owner}
        now={new Date()}
      />
      <section aria-labelledby="categories-heading" className="grid gap-4">
        <div className="grid gap-1">
          <h2 id="categories-heading" className="font-semibold">
            Categories
          </h2>
          <p className="text-sm text-muted-foreground">
            People pick one when they suggest an idea, and filter the board by them.
          </p>
        </div>
        {board.categories.length > 0 ? (
          <ul className="divide-y divide-divider overflow-hidden rounded-xl border border-border bg-card">
            {board.categories.map((c) => (
              <CategoryRow key={c.id} projectId={projectId} id={c.id} name={c.name} />
            ))}
          </ul>
        ) : null}
        <AddCategoryForm projectId={projectId} />
      </section>
    </div>
  );
}

function Duplicates({
  projectId,
  ideaId,
  ideas,
}: {
  projectId: string;
  ideaId: string;
  ideas: OwnerIdea[];
}) {
  if (ideas.length === 0) return null;
  return (
    <div className="mt-1 grid gap-1 text-[0.8125rem]" data-testid="likely-duplicates">
      <p className="font-semibold">Possibly already on the board:</p>
      <ul className="grid gap-2 text-muted-foreground">
        {ideas.map((d) => (
          <li key={d.id} className="grid gap-1">
            <span className="break-words">
              {d.title} · {d.votes} {d.votes === 1 ? "vote" : "votes"}
            </span>
            <MergeIntoButton
              projectId={projectId}
              ideaId={ideaId}
              target={{ id: d.id, title: d.title }}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
