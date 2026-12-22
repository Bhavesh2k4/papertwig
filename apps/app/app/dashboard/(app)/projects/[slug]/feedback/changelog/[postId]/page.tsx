import { PostId } from "@papertwig/core/changelog";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PostEditorPage } from "../post-page";

export const metadata: Metadata = { title: "Post · Acorn Feedback" };
export const dynamic = "force-dynamic";

// One changelog post's editor (Phase 7 slice 6). `?saved=1` follows saving a new post.
export default async function PostPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; postId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug, postId } = await params;
  const id = PostId.safeParse(postId);
  if (!id.success) notFound();
  const justSaved = (await searchParams).saved === "1";
  return <PostEditorPage slug={slug} postId={id.data} justSaved={justSaved} />;
}
