import type { Metadata } from "next";
import { WallEditorPage } from "../wall-page";

export const metadata: Metadata = { title: "New wall · Dandelion Testimonials" };
export const dynamic = "force-dynamic";

// A new testimonial wall (Phase 8 slice 7). Creating it goes on to its own page.
export default async function NewWallPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <WallEditorPage slug={slug} wallId={null} justSaved={false} />;
}
