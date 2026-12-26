import type { IdeaFilters } from "@papertwig/core/idea-board";
import type { OwnerIdea } from "@papertwig/db/feedback";
import Link from "next/link";
import { LocalTime } from "../../../../local-time";
import { IdeaDecision } from "./feedback-forms";
import { MergeHint } from "./idea-forms";
import { IdeaComments, IdeaTag, votesText } from "./idea-parts";

/** The waiting or the declined ideas, a row each: the idea, and what can be done with it. */
export function IdeaRows({
  projectId,
  projectName,
  base,
  filters,
  ideas,
  like,
}: {
  projectId: string;
  projectName: string;
  base: string;
  filters: IdeaFilters;
  ideas: OwnerIdea[];
  /** The idea on the board a waiting one looks like. */
  like: Map<string, OwnerIdea>;
}) {
  return (
    <ul
      data-testid="owner-ideas"
      className="m-0 list-none divide-y divide-divider overflow-hidden rounded-sm border border-border bg-card p-0"
    >
      {ideas.map((i) => {
        const same = like.get(i.id);
        const href = `${base}/${i.id}`;
        return (
          <li key={i.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-[18px] py-4">
            <div className="grid min-w-0 flex-1 basis-72 gap-1">
              <h2 className="text-[0.9375rem] font-semibold break-words">
                <Link
                  href={href}
                  className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {i.title}
                </Link>
              </h2>
              {i.details ? (
                <p className="line-clamp-4 max-w-[68ch] text-sm text-pretty whitespace-pre-line break-words text-muted-foreground">
                  {i.details}
                </p>
              ) : null}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-muted-foreground">
                <span className="break-all">
                  {i.authorEmail ? (i.authorName ?? i.authorEmail) : projectName}
                </span>
                <LocalTime at={i.createdAt} show="day" />
                {i.categoryId && i.categoryName ? (
                  <IdeaTag
                    base={base}
                    filters={filters}
                    tag={{ id: i.categoryId, name: i.categoryName }}
                  />
                ) : null}
                {i.votes > 0 ? <span className="tabular-nums">{votesText(i.votes)}</span> : null}
                <IdeaComments href={href} comments={i.comments} reported={i.reported} />
              </div>
              {i.mergedInto ? (
                <p className="text-[0.8125rem] text-muted-foreground" data-testid="merged-into">
                  Merged into{" "}
                  <Link
                    href={`${base}/${i.mergedInto.id}`}
                    className="font-medium text-foreground underline underline-offset-4"
                  >
                    {i.mergedInto.title}
                  </Link>
                </p>
              ) : null}
              {same ? (
                <MergeHint
                  projectId={projectId}
                  ideaId={i.id}
                  target={{ id: same.id, title: same.title }}
                  votes={votesText(same.votes)}
                />
              ) : null}
            </div>
            {i.mergedInto ? null : (
              <IdeaDecision
                projectId={projectId}
                ideaId={i.id}
                title={i.title}
                approve
                decline={i.status === "pending"}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}
