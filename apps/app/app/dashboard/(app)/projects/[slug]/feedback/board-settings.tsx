import { nextDigestAt } from "@papertwig/core/feedback-digest";
import { hasFeature, PLANS, type PlanKey } from "@papertwig/core/plans";
import type { BoardSettings } from "@papertwig/db/feedback";
import type { ReactNode } from "react";
import { LocalTime } from "../../../../local-time";
import { UpgradeButton } from "../../../../upgrade-button";
import { DigestSwitch } from "./digest-switch";
import { TagList } from "./tag-list";

/** Feedback's Settings: a line each, its name at the left and its control at the right. */
export function FeedbackSettings({
  projectId,
  board,
  tagIdeas,
  plan,
  owner,
}: {
  projectId: string;
  board: BoardSettings;
  /** How many ideas have each tag. */
  tagIdeas: Record<string, number>;
  plan: PlanKey;
  owner: boolean;
}) {
  const { digest } = board;
  const allowed = hasFeature(plan, "feedbackDigest");
  return (
    <div className="divide-y divide-divider overflow-hidden rounded-sm border border-border bg-card">
      <Line
        id="digest-heading"
        name="Weekly email"
        note="New posts, and the ideas each person follows that moved. Sent on Mondays."
      >
        <DigestSwitch projectId={projectId} on={digest.on} allowed={allowed}>
          <div
            className="grid gap-0.5 pt-0.5 text-[0.8125rem] text-muted-foreground"
            data-testid="digest-note"
          >
            {allowed ? (
              <p>
                {digest.on ? (
                  <>
                    Next: <LocalTime at={nextDigestAt(new Date())} show="weekday" />, if there is
                    news.{" "}
                  </>
                ) : null}
                {people(digest.followers)} {digest.followers === 1 ? "follows" : "follow"} your
                ideas.
              </p>
            ) : (
              <p>{owner ? <UpgradeButton owner={owner} variant="link" /> : "Paid plans"}</p>
            )}
            {digest.week && digest.sent > 0 ? (
              <p>
                Last sent <LocalTime at={new Date(`${digest.week}T08:00:00Z`)} show="day" /> to{" "}
                {people(digest.sent)}.
              </p>
            ) : null}
          </div>
        </DigestSwitch>
      </Line>
      <Line
        id="branding-heading"
        name="“Made with papertwig”"
        note="The small line under your board and in its embeds."
      >
        {PLANS[plan].badgeRemovable ? (
          <p className="text-sm">Removed on your plan.</p>
        ) : (
          <p className="text-sm">
            Shown on the Free plan. {owner ? <UpgradeButton owner={owner} variant="link" /> : null}
          </p>
        )}
      </Line>
      <Line id="tags-heading" name="Tags" note="People pick one when they suggest an idea.">
        <TagList
          projectId={projectId}
          tags={board.categories.map((c) => ({ ...c, ideas: tagIdeas[c.id] ?? 0 }))}
        />
      </Line>
    </div>
  );
}

function people(n: number): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? "person" : "people"}`;
}

function Line({
  id,
  name,
  note,
  children,
}: {
  id: string;
  name: string;
  note: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="grid gap-x-10 gap-y-3 px-[18px] py-[22px] md:grid-cols-[300px_minmax(0,1fr)]"
    >
      <div className="grid content-start gap-0.5">
        <h2 id={id} className="text-sm font-semibold">
          {name}
        </h2>
        <p className="text-[0.8125rem] text-muted-foreground">{note}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
