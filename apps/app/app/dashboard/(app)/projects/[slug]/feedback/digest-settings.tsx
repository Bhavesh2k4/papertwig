import { nextDigestAt } from "@papertwig/core/feedback-digest";
import { hasFeature, type PlanKey } from "@papertwig/core/plans";
import type { BoardSettings } from "@papertwig/db/feedback";
import { UpgradeButton } from "../../../../upgrade-button";
import { DigestForm } from "./feedback-forms";

// Feedback › Settings › Weekly email (Phase 7 slice 8): the switch, then when the next one
// goes and to about how many, and how the last one went. Paid plans only (core plans.ts);
// on Free the switch is off with Upgrade, and one left on from a paid plan can be switched
// off.

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const count = new Intl.NumberFormat("en-GB");

function people(n: number): string {
  return `${count.format(n)} ${n === 1 ? "person" : "people"}`;
}

/** How the last week went, or null before any was sent. */
function lastLine(digest: BoardSettings["digest"]): string | null {
  if (!digest.week || (digest.sent === 0 && !digest.stoppedAt)) return null;
  const sent = day.format(new Date(`${digest.week}T08:00:00Z`));
  return digest.stoppedAt
    ? `Sent ${sent} to ${people(digest.sent)}, then this month's emails ran out.`
    : `Last sent ${sent} to ${people(digest.sent)}.`;
}

export function DigestSettings({
  projectId,
  digest,
  plan,
  owner,
  now,
}: {
  projectId: string;
  digest: BoardSettings["digest"];
  plan: PlanKey;
  owner: boolean;
  now: Date;
}) {
  const allowed = hasFeature(plan, "feedbackDigest");
  const last = lastLine(digest);
  const followers = `${people(digest.followers)} ${digest.followers === 1 ? "follows" : "follow"} your ideas.`;
  const next = digest.on
    ? `Next: Monday ${day.format(nextDigestAt(now))}, 08:00 UTC, if anything happened that week. ${followers}`
    : followers;
  const note = (
    <div className="grid gap-1 text-sm text-muted-foreground" data-testid="digest-note">
      {allowed ? (
        <p>{next}</p>
      ) : (
        <p>
          Paid plans send this email. <UpgradeButton owner={owner} variant="link" />
        </p>
      )}
      {last ? <p>{last}</p> : null}
      <p>Each email counts toward your monthly emails. People can unsubscribe in one click.</p>
    </div>
  );
  return (
    <section
      aria-labelledby="digest-heading"
      className="grid gap-4 rounded-xl border border-border bg-card p-[18px]"
    >
      <h2 id="digest-heading" className="font-semibold">
        Weekly email
      </h2>
      <DigestForm projectId={projectId} on={digest.on} allowed={allowed} note={note} />
    </section>
  );
}
