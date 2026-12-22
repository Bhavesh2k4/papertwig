import { canManageWorkspace, currentPeriod, PLANS, pagesHost } from "@papertwig/core";
import { hasFeature } from "@papertwig/core/plans";
import { getPost } from "@papertwig/db/changelog";
import { type NoticeStatus, noticeStatus, postIdeaIds } from "@papertwig/db/changelog-ideas";
import { getBoard, listIdeas } from "@papertwig/db/feedback";
import { accountMonth } from "@papertwig/db/usage";
import { Badge } from "@papertwig/ui/components/badge";
import { ArrowLeftIcon, ExternalLinkIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pagesSite } from "@/lib/server.ts";
import { projectHref } from "../../../../../nav";
import { PageFrame } from "../../../../../page-frame";
import { withProject } from "../../../../../project-context";
import { UpgradeButton } from "../../../../../upgrade-button";
import { type EditedPost, PostEditor } from "../changelog-forms";

// A changelog post's editor page (Phase 7 slice 6), new or existing: changelog/new and
// changelog/[postId] both render this. Not found without a board, or for another
// workspace's post. Slice 7: the board's ideas to link, and what publishing emails.

const at = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
});
const on = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const count = new Intl.NumberFormat("en-GB");

function voters(n: number): string {
  return `${n} ${n === 1 ? "voter" : "voters"}`;
}

/** The line under the ideas about the voters' emails. */
function noticeText(
  status: NoticeStatus | null,
  published: boolean,
  emailsLeft: number,
  now: Date,
): string {
  const how = "Publishing emails each confirmed voter of these ideas once, 10 minutes later.";
  if (!status) return how;
  if (!published) {
    return `${how} The saved ideas have ${voters(status.waiting)}; ${count.format(emailsLeft)} emails left this month.`;
  }
  const total = status.sent + status.waiting;
  if (status.stoppedAt) {
    return `Emailed ${status.sent} of ${voters(total)}: this month's emails ran out.`;
  }
  if (status.notifyAfter && status.notifyAfter > now && status.waiting > 0) {
    return `Emails ${voters(status.waiting)} at ${at.format(status.notifyAfter)}. Unpublish before then to cancel.`;
  }
  if (status.sent > 0) {
    const date = status.notifyAfter ? ` on ${on.format(status.notifyAfter)}` : "";
    const more = status.waiting > 0 ? ` Sending to ${status.waiting} more.` : "";
    return `Emailed ${voters(status.sent)}${date}.${more}`;
  }
  return status.waiting > 0
    ? `Sending to ${voters(status.waiting)}.`
    : "No one to email: these ideas have no confirmed, subscribed voters.";
}

export async function PostEditorPage({
  slug,
  postId,
  justSaved,
}: {
  slug: string;
  postId: string | null;
  justSaved: boolean;
}) {
  const now = new Date();
  const { project, post, ideas, linked, status, canEmail, owner, emailsLeft } = await withProject(
    slug,
    async ({ db, workspace, project }) => {
      const board = await getBoard(workspace.id, db, project.id);
      if (!board) notFound();
      const post = postId ? await getPost(workspace.id, db, project.id, postId) : null;
      if (postId && !post) notFound();
      const canEmail = hasFeature(workspace.plan, "shippedEmails");
      const used = canEmail
        ? await accountMonth(workspace.id, db, "emails", currentPeriod(now))
        : 0;
      return {
        project,
        post,
        ideas: await listIdeas(workspace.id, db, project.id, "public"),
        linked: post ? await postIdeaIds(workspace.id, db, post.id) : [],
        status: post && canEmail ? await noticeStatus(workspace.id, db, post.id) : null,
        canEmail,
        owner: canManageWorkspace(workspace.role),
        emailsLeft: Math.max(0, PLANS[workspace.plan].limits.emails - used),
      };
    },
  );
  const site = pagesSite();
  const changelogUrl = `${site.protocol}//${pagesHost(site, project.slug)}/changelog`;
  const edited: EditedPost | null = post
    ? {
        id: post.id,
        title: post.title,
        slug: post.slug,
        bodyMd: post.bodyMd,
        tags: post.tags,
        status: post.status,
        dated: post.publishedAt !== null,
      }
    : null;
  const published = post?.status === "published";
  const notice = (
    <p className="text-sm text-muted-foreground" data-testid="shipped-notice">
      {canEmail ? (
        // With nothing linked or sent yet, only how it works.
        noticeText(linked.length > 0 || status?.sent ? status : null, published, emailsLeft, now)
      ) : (
        <>
          Paid plans email each voter when their idea ships.{" "}
          <UpgradeButton owner={owner} variant="link" />
        </>
      )}
    </p>
  );

  return (
    <PageFrame>
      <div data-tool="feedback" className="grid max-w-3xl gap-6">
        <Link
          href={`${projectHref(project.slug, "/feedback")}?tab=changelog`}
          className="inline-flex items-center gap-1.5 justify-self-start rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeftIcon aria-hidden className="size-4" />
          All posts
        </Link>
        <section
          aria-labelledby="post-heading"
          className="grid gap-5 rounded-xl border border-border bg-card p-[18px]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="post-heading" className="flex items-center gap-2 text-lg font-semibold">
              {post ? "Edit post" : "New post"}
              {post ? (
                <Badge variant={published ? "tool" : "secondary"} data-testid="post-status">
                  {published ? "Published" : "Draft"}
                </Badge>
              ) : null}
            </h2>
            {post && published ? (
              <a
                href={`${changelogUrl}/${post.slug}`}
                target="_blank"
                rel="noopener"
                className="inline-flex items-center gap-1.5 rounded-sm text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ExternalLinkIcon aria-hidden className="size-4" />
                View post<span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : null}
          </div>
          <PostEditor
            key={post?.id ?? "new"}
            projectId={project.id}
            projectSlug={project.slug}
            changelogUrl={changelogUrl}
            post={edited}
            justSaved={justSaved}
            ideas={ideas.map((i) => ({ id: i.id, title: i.title, votes: i.votes }))}
            linked={linked}
            notice={notice}
          />
        </section>
      </div>
    </PageFrame>
  );
}
