import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { WallEditorPage } from "../wall-page";

export const metadata: Metadata = { title: "Wall · Dandelion Testimonials" };
export const dynamic = "force-dynamic";

// One testimonial wall's settings (Phase 8 slice 7). `?saved=1` follows creating it.
export default async function WallPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; wallId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug, wallId } = await params;
  const id = z.uuid().safeParse(wallId);
  if (!id.success) notFound();
  const justSaved = (await searchParams).saved === "1";
  return <WallEditorPage slug={slug} wallId={id.data} justSaved={justSaved} />;
}
