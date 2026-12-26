import { pagesHost } from "@papertwig/core";
import {
  BoardIdeaStatus,
  IdeaId,
  PUBLIC_IDEA_STATUSES,
  STATUS_LABELS,
} from "@papertwig/core/feedback";
// The same words in the address as the waitlist's list of people.
import { WaitlistQuery as PeopleQuery } from "@papertwig/core/waitlist-owner";
import { IDEA_COMMENTS_LIMIT, listIdeaComments } from "@papertwig/db/comment-owner";
import { getBoard, ideaCounts } from "@papertwig/db/feedback";
import { getIdea, listIdeaVoters, type OwnerIdeaPage } from "@papertwig/db/idea-owner";
import { ArrowLeftIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pagesSite } from "@/lib/server.ts";
import { LocalTime } from "../../../../../local-time";
import { projectHref } from "../../../../../nav";
import { PageFrame } from "../../../../../page-frame";
import { withProject } from "../../../../../project-context";
import { CommentList } from "../comment-forms";
import { IdeaDecision } from "../feedback-forms";
import { FeedbackNav } from "../feedback-nav";
import { votesText } from "../idea-parts";
import { IdeaReply } from "../idea-reply";
import { IdeaStatusMenus } from "../idea-status";
import { MergeIdea } from "../merge-idea";
import { VoterList } from "../voter-list";

export const metadata: Metadata = { title: "Idea · Acorn Feedback" };
export const dynamic = "force-dynamic";

// One idea in the dashboard (owner's pick, 2026-12-26): the idea across the top with its
// status, then the reply and comments beside who voted (names and addresses, which only the
// owner and members see). A merged idea shows where it went, and no tools (its comments
// moved with it).

export default async function IdeaPage({
  params: route,
  searchParams,
}: {
  params: Promise<{ slug: string; ideaId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug, ideaId: rawId } = await route;
  const ideaId = IdeaId.safeParse(rawId);
  if (!ideaId.success) notFound();
  const query = await searchParams;
  const { q, page } = PeopleQuery.parse(query);
  const { project, enabled, counts, idea, comments, voters } = await withProject(
    slug,
    async ({ db, workspace, project }) => {
      const board = await getBoard(workspace.id, db, project.id);
      const idea = board ? await getIdea(workspace.id, db, project.id, ideaId.data) : null;
      if (!board || !idea) notFound();
      const found = {
        project,
        enabled: board.enabled,
        counts: await ideaCounts(workspace.id, db, project.id),
        idea,
      };
      if (idea.mergedInto) return { ...found, comments: [], voters: null };
      return {
        ...found,
        comments: await listIdeaComments(workspace.id, db, project.id, idea.id),
        voters: await listIdeaVoters(workspace.id, db, project.id, idea.id, { q, page }),
      };
    },
  );
  const base = projectHref(project.slug, "/feedback");
  const waiting = idea.status === "pending";
  const boardStatus = BoardIdeaStatus.safeParse(idea.status);
  const ids = { projectId: project.id, ideaId: idea.id };
  const merge = <MergeIdea {...ids} asked={query.merge === "1"} />;
  const site = pagesSite();
  const viewUrl = enabled
    ? `${site.protocol}//${pagesHost(site, project.slug)}/feedback/${idea.id}`
    : null;

  return (
    <PageFrame>
      <div data-tool="feedback" className="grid grid-cols-[minmax(0,1fr)] gap-5">
        <FeedbackNav base={base} counts={counts} current={waiting ? "waiting" : "ideas"} />
        <div className="grid gap-4">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Link
              href={waiting || idea.status === "declined" ? `${base}?show=${idea.status}` : base}
              className="mr-auto inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring max-sm:w-full"
            >
              <ArrowLeftIcon aria-hidden className="size-4" />
              {waiting ? "Waiting" : idea.status === "declined" ? "Declined" : "All ideas"}
            </Link>
            {idea.mergedInto ? null : boardStatus.success ? (
              <IdeaStatusMenus {...ids} status={boardStatus.data} viewUrl={viewUrl}>
                {merge}
              </IdeaStatusMenus>
            ) : (
              <>
                <IdeaDecision {...ids} title={idea.title} approve decline={waiting} />
                {merge}
              </>
            )}
          </div>

          <div className="overflow-hidden rounded-sm border border-border bg-card">
            <Heading idea={idea} projectName={project.name} />
            {idea.mergedInto ? (
              <p role="status" data-testid="merged-into" className="px-6 py-4 text-sm">
                Merged into{" "}
                <Link
                  href={`${base}/${idea.mergedInto.id}`}
                  className="font-medium underline underline-offset-4"
                >
                  {idea.mergedInto.title}
                </Link>
                . Its votes moved there.
              </p>
            ) : (
              <div className="grid lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
                <section
                  aria-labelledby="comments-heading"
                  className="grid min-w-0 content-start gap-3 p-6"
                >
                  <h2 id="comments-heading" className="scroll-mt-32 text-sm font-semibold">
                    Comments{" "}
                    <span className="font-normal text-subtle-foreground tabular-nums">
                      {comments.length}
                    </span>
                  </h2>
                  <IdeaReply
                    {...ids}
                    projectName={project.name}
                    reply={idea.reply}
                    isPublic={PUBLIC_IDEA_STATUSES.includes(idea.status)}
                  />
                  <CommentList projectId={project.id} comments={comments} />
                  {comments.length >= IDEA_COMMENTS_LIMIT ? (
                    <p className="text-[0.8125rem] text-muted-foreground">
                      The newest {IDEA_COMMENTS_LIMIT}.
                    </p>
                  ) : null}
                </section>
                <section
                  aria-labelledby="voters-heading"
                  className="min-w-0 border-border bg-background max-lg:border-t lg:border-l"
                >
                  <h2
                    id="voters-heading"
                    data-testid="idea-votes"
                    className="scroll-mt-32 border-b border-divider px-6 pt-6 pb-4 text-sm font-semibold tabular-nums"
                  >
                    {votesText(idea.votes)}
                  </h2>
                  {voters ? <VoterList list={voters} q={q} href={`${base}/${idea.id}`} /> : null}
                </section>
              </div>
            )}
          </div>
        </div>
      </div>
    </PageFrame>
  );
}

/** The idea in its person's words, with who asked and when. */
function Heading({ idea, projectName }: { idea: OwnerIdeaPage; projectName: string }) {
  const off = !BoardIdeaStatus.safeParse(idea.status).success;
  return (
    <section aria-labelledby="idea-title" className="grid gap-2 border-b border-divider px-6 py-5">
      <h2
        id="idea-title"
        className="text-2xl font-semibold tracking-[-0.02em] text-pretty break-words"
      >
        {idea.title}
      </h2>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-muted-foreground">
        {off ? (
          <span className="font-medium text-foreground">{STATUS_LABELS[idea.status]}</span>
        ) : null}
        <span className="break-words">
          {idea.authorEmail ? (idea.authorName ?? "No name") : projectName}
        </span>
        {idea.authorEmail ? <span className="break-all">{idea.authorEmail}</span> : null}
        <LocalTime at={idea.createdAt} show="day" />
        {idea.categoryName ? (
          <span className="rounded-sm bg-muted px-1.5 py-0.5 text-xs text-foreground">
            {idea.categoryName}
          </span>
        ) : null}
      </p>
      {idea.details ? (
        <p className="max-w-[70ch] pt-1 text-[0.9375rem] leading-relaxed break-words whitespace-pre-line">
          {idea.details}
        </p>
      ) : null}
    </section>
  );
}
