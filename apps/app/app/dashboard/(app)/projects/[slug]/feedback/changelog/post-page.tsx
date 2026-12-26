import { canManageWorkspace, pagesHost } from "@papertwig/core";
import { hasFeature } from "@papertwig/core/plans";
import { getPost } from "@papertwig/db/changelog";
import { postIdeas } from "@papertwig/db/changelog-dashboard";
import { type NoticeStatus, noticeStatus } from "@papertwig/db/changelog-ideas";
import { getBoard, ideaCounts } from "@papertwig/db/feedback";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { pagesSite } from "@/lib/server.ts";
import { LocalTime } from "../../../../../local-time";
import { projectHref } from "../../../../../nav";
import { PageFrame } from "../../../../../page-frame";
import { withProject } from "../../../../../project-context";
import { UpgradeButton } from "../../../../../upgrade-button";
import { type EditedPost, PostEditor } from "../changelog-forms";
import { FeedbackNav } from "../feedback-nav";

// The page a changelog post is written on, new or existing: changelog/new and
// changelog/[postId] both render this. Not found without a board, or for another
// workspace's post.

function voters(n: number): string {
  return `${n} ${n === 1 ? "voter" : "voters"}`;
}

const SHIPS = "Publishing marks them Shipped";

/** On a paid plan: who publishing emails, or did. */
function noticeText(status: NoticeStatus | null, published: boolean, now: Date): ReactNode {
  const how = `${SHIPS} and emails their voters 10 minutes later.`;
  if (!status) return how;
  if (!published) return `${how} That is ${voters(status.waiting)} now.`;
  if (status.notifyAfter && status.notifyAfter > now && status.waiting > 0) {
    return (
      <>
        Emails {voters(status.waiting)} at <LocalTime at={status.notifyAfter} show="time" />.
        Unpublish before then to cancel.
      </>
    );
  }
  if (status.sent > 0) {
    const more = status.waiting > 0 ? ` Sending to ${status.waiting} more.` : "";
    return (
      <>
        Emailed {voters(status.sent)}
        {status.notifyAfter ? (
          <>
            {" "}
            on <LocalTime at={status.notifyAfter} show="date" />
          </>
        ) : null}
        .{more}
      </>
    );
  }
  return status.waiting > 0
    ? `Sending to ${voters(status.waiting)}.`
    : "No one to email: no confirmed voters who still want emails.";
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
  const { project, post, counts, linked, status, canEmail, owner } = await withProject(
    slug,
    async ({ db, workspace, project }) => {
      const board = await getBoard(workspace.id, db, project.id);
      if (!board) notFound();
      const post = postId ? await getPost(workspace.id, db, project.id, postId) : null;
      if (postId && !post) notFound();
      const canEmail = hasFeature(workspace.plan, "shippedEmails");
      return {
        project,
        post,
        counts: await ideaCounts(workspace.id, db, project.id),
        linked: post ? await postIdeas(workspace.id, db, post.id) : [],
        status: post && canEmail ? await noticeStatus(workspace.id, db, post.id) : null,
        canEmail,
        owner: canManageWorkspace(workspace.role),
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
  const base = projectHref(project.slug, "/feedback");
  const notice = (
    <p className="text-[0.8125rem] text-muted-foreground" data-testid="shipped-notice">
      {canEmail ? (
        // With nothing linked or sent yet, only how it works.
        noticeText(
          linked.length > 0 || status?.sent ? status : null,
          post?.status === "published",
          now,
        )
      ) : (
        <>
          {SHIPS}. Paid plans also email their voters.{" "}
          <UpgradeButton owner={owner} variant="link" />
        </>
      )}
    </p>
  );

  return (
    <PageFrame>
      <div data-tool="feedback" className="grid grid-cols-[minmax(0,1fr)] gap-5">
        <FeedbackNav base={base} counts={counts} current="changelog" />
        <PostEditor
          key={post?.id ?? "new"}
          projectId={project.id}
          projectSlug={project.slug}
          base={base}
          changelogUrl={changelogUrl}
          post={edited}
          justSaved={justSaved}
          linked={linked}
          notice={notice}
        />
      </div>
    </PageFrame>
  );
}
