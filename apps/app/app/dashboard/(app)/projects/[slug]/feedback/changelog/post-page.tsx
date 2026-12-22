import { pagesHost } from "@papertwig/core";
import { getPost } from "@papertwig/db/changelog";
import { getBoard } from "@papertwig/db/feedback";
import { Badge } from "@papertwig/ui/components/badge";
import { ArrowLeftIcon, ExternalLinkIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pagesSite } from "@/lib/server.ts";
import { projectHref } from "../../../../../nav";
import { PageFrame } from "../../../../../page-frame";
import { withProject } from "../../../../../project-context";
import { type EditedPost, PostEditor } from "../changelog-forms";

// A changelog post's editor page (Phase 7 slice 6), new or existing: changelog/new and
// changelog/[postId] both render this. Not found without a board, or for another
// workspace's post.

export async function PostEditorPage({
  slug,
  postId,
  justSaved,
}: {
  slug: string;
  postId: string | null;
  justSaved: boolean;
}) {
  const { project, post } = await withProject(slug, async ({ db, workspace, project }) => {
    const board = await getBoard(workspace.id, db, project.id);
    if (!board) notFound();
    const post = postId ? await getPost(workspace.id, db, project.id, postId) : null;
    if (postId && !post) notFound();
    return { project, post };
  });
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
          />
        </section>
      </div>
    </PageFrame>
  );
}
