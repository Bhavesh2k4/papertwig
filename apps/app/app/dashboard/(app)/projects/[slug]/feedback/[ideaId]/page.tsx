import {
  BoardIdeaStatus,
  IdeaId,
  PUBLIC_IDEA_STATUSES,
  STATUS_LABELS,
} from "@papertwig/core/feedback";
import { IDEA_COMMENTS_LIMIT, listIdeaComments } from "@papertwig/db/comment-owner";
import { getBoard, listIdeas } from "@papertwig/db/feedback";
import { getIdea, IDEA_VOTERS_LIMIT, type OwnerIdeaPage } from "@papertwig/db/idea-owner";
import { Badge } from "@papertwig/ui/components/badge";
import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { projectHref } from "../../../../../nav";
import { PageFrame } from "../../../../../page-frame";
import { withProject } from "../../../../../project-context";
import { CommentList } from "../comment-forms";
import { CustomerVoteForm } from "../customer-forms";
import { IdeaDecision } from "../feedback-forms";
import { MergeForm, ReplyForm, StatusForm } from "../idea-forms";

export const metadata: Metadata = { title: "Idea · Acorn Feedback" };
export const dynamic = "force-dynamic";

// One idea in the dashboard (Phase 7 slice 3): its status and votes, who voted (names and
// addresses, which only the owner and members see), the official reply, its comments with
// Hide and Delete (slice 4b), a vote added for a customer, and merging it into another idea.
// A merged idea shows where it went, and no tools (its comments moved with it).

const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default async function IdeaPage({
  params: route,
}: {
  params: Promise<{ slug: string; ideaId: string }>;
}) {
  const { slug, ideaId: rawId } = await route;
  const ideaId = IdeaId.safeParse(rawId);
  if (!ideaId.success) notFound();
  const { project, idea, onBoard, comments } = await withProject(
    slug,
    async ({ db, workspace, project }) => {
      const board = await getBoard(workspace.id, db, project.id);
      const idea = board ? await getIdea(workspace.id, db, project.id, ideaId.data) : null;
      if (!idea) notFound();
      if (idea.mergedInto) return { project, idea, onBoard: [], comments: [] };
      return {
        project,
        idea,
        onBoard: await listIdeas(workspace.id, db, project.id, "public"),
        comments: await listIdeaComments(workspace.id, db, project.id, idea.id),
      };
    },
  );
  const base = projectHref(project.slug, "/feedback");
  const back =
    idea.status === "pending"
      ? base
      : idea.status === "declined"
        ? `${base}?show=declined`
        : `${base}?show=public`;
  const isPublic = PUBLIC_IDEA_STATUSES.includes(idea.status);
  const boardStatus = BoardIdeaStatus.safeParse(idea.status);
  const ids = { projectId: project.id, ideaId: idea.id };

  return (
    <PageFrame>
      <div data-tool="feedback" className="grid max-w-3xl gap-6">
        <Link
          href={back}
          className="inline-flex items-center gap-1.5 justify-self-start rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeftIcon aria-hidden className="size-4" />
          All ideas
        </Link>

        <section
          aria-labelledby="idea-title"
          className="grid gap-3 rounded-xl border border-border bg-card p-[18px]"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="grid min-w-0 gap-2">
              <h2 id="idea-title" className="text-lg font-semibold break-words">
                {idea.title}
              </h2>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-subtle-foreground">
                <Badge variant={isPublic ? "tool" : "secondary"}>
                  {STATUS_LABELS[idea.status]}
                </Badge>
                <span data-testid="idea-votes">
                  {idea.votes} {idea.votes === 1 ? "vote" : "votes"}
                </span>
                <span className="break-all">
                  {idea.authorName ?? "No name"}
                  {idea.authorEmail ? ` · ${idea.authorEmail}` : ""}
                </span>
                <time dateTime={idea.createdAt.toISOString()}>{date.format(idea.createdAt)}</time>
                {idea.categoryName ? <span>{idea.categoryName}</span> : null}
              </p>
            </div>
            {idea.mergedInto ? null : (
              <IdeaDecision
                {...ids}
                title={idea.title}
                approve={!isPublic}
                decline={idea.status !== "declined"}
              />
            )}
          </div>
          {idea.details ? (
            <p className="text-sm whitespace-pre-line break-words text-muted-foreground">
              {idea.details}
            </p>
          ) : null}
          {boardStatus.success && !idea.mergedInto ? (
            <div className="border-t border-divider pt-3">
              <StatusForm {...ids} status={boardStatus.data} />
            </div>
          ) : null}
        </section>

        {idea.mergedInto ? (
          <p
            role="status"
            data-testid="merged-into"
            className="rounded-xl border border-border bg-card px-[18px] py-3 text-sm"
          >
            Merged into{" "}
            <Link
              href={`${base}/${idea.mergedInto.id}`}
              className="font-medium underline underline-offset-4"
            >
              {idea.mergedInto.title}
            </Link>
            . Its votes moved there. A merge can’t be undone.
          </p>
        ) : (
          <>
            <Card heading="Reply" id="reply-heading">
              <ReplyForm {...ids} reply={idea.reply?.text ?? null} />
              {idea.reply ? (
                <p className="text-xs text-muted-foreground">
                  Last saved{" "}
                  <time dateTime={idea.reply.at.toISOString()}>{date.format(idea.reply.at)}</time>.
                  {isPublic ? "" : " It shows once the idea is on the board."}
                </p>
              ) : null}
            </Card>

            <Card heading={`Comments (${comments.length})`} id="comments-heading">
              <CommentList
                projectId={project.id}
                comments={comments.map((c) => ({
                  ...c,
                  date: date.format(c.createdAt),
                  createdAt: c.createdAt.toISOString(),
                }))}
              />
              {comments.length >= IDEA_COMMENTS_LIMIT ? (
                <p className="text-xs text-muted-foreground">
                  Showing the newest {IDEA_COMMENTS_LIMIT} comments.
                </p>
              ) : null}
            </Card>

            <Card heading={`Voters (${idea.voters.length})`} id="voters-heading">
              <Voters idea={idea} />
              {isPublic ? (
                <div className="grid gap-3 border-t border-divider pt-4">
                  <h3 className="text-sm font-semibold">Add a vote for a customer</h3>
                  <CustomerVoteForm {...ids} />
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Approve the idea to add votes for customers.
                </p>
              )}
            </Card>

            <Card heading="Merge" id="merge-heading">
              <MergeForm
                {...ids}
                targets={onBoard
                  .filter((i) => i.id !== idea.id)
                  .map((i) => ({ id: i.id, title: i.title, votes: i.votes }))}
              />
            </Card>
          </>
        )}
      </div>
    </PageFrame>
  );
}

function Card({
  heading,
  id,
  children,
}: {
  heading: string;
  id: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="grid gap-4 rounded-xl border border-border bg-card p-[18px]"
    >
      <h2 id={id} className="font-semibold">
        {heading}
      </h2>
      {children}
    </section>
  );
}

function Voters({ idea }: { idea: OwnerIdeaPage }) {
  if (idea.voters.length === 0) {
    return <p className="text-sm text-muted-foreground">No votes yet.</p>;
  }
  return (
    <>
      <ul className="grid gap-2 text-sm" data-testid="idea-voters">
        {idea.voters.map((v) => (
          <li
            key={v.id}
            className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5"
          >
            <span className="min-w-0 break-all">
              <span className="font-medium">{v.name ?? "No name"}</span>
              <span className="text-muted-foreground"> · {v.email}</span>
            </span>
            <span className="text-[0.8125rem] text-subtle-foreground">
              {v.confirmed ? "Counted" : "Waiting for their email link"} ·{" "}
              <time dateTime={v.votedAt.toISOString()}>{date.format(v.votedAt)}</time>
            </span>
          </li>
        ))}
      </ul>
      {idea.voters.length >= IDEA_VOTERS_LIMIT ? (
        <p className="text-xs text-muted-foreground">
          Showing the newest {IDEA_VOTERS_LIMIT} voters.
        </p>
      ) : null}
    </>
  );
}
