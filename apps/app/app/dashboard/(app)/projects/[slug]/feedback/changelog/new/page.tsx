import type { Metadata } from "next";
import { PostEditorPage } from "../post-page";

export const metadata: Metadata = { title: "New post · Acorn Feedback" };
export const dynamic = "force-dynamic";

// A new changelog post (Phase 7 slice 6). Saving it goes on to its own page.
export default async function NewPostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <PostEditorPage slug={slug} postId={null} justSaved={false} />;
}
