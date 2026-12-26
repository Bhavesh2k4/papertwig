import { wallPhotosPath, wallTheme } from "@papertwig/core/testimonial-wall";
import { MadeWith } from "@papertwig/ui/form";
import { themeStyleOf } from "@papertwig/ui/form-theme";
import { WallView } from "@papertwig/ui/wall";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { badgeLink } from "@/lib/server.ts";
import { WallBeacon } from "../../../testimonials/wall-beacon";
import { loadRequestWall } from "../../../testimonials/wall-data";
import { EmbedFrame } from "../../[formSlug]/embed-frame";

export const dynamic = "force-dynamic";

// GET /embed/testimonials/<wall>: a testimonial wall in the iframe the embed loader
// (apps/widget, `data-papertwig-wall`) puts on the owner's site (Phase 8 slice 7). The same
// view as the hosted wall without its heading, telling the loader its height (EmbedFrame).
// The sites that may frame it come from the wall (proxy.ts). Not in search results, and no
// review markup: that belongs to the hosted page.

type Props = { params: Promise<{ wallSlug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const wall = await loadRequestWall((await params).wallSlug);
  return {
    title: wall ? `Testimonials · ${wall.snapshot.projectName}` : "Page not found",
    robots: { index: false },
  };
}

export default async function WallEmbedPage({ params }: Props) {
  const wall = await loadRequestWall((await params).wallSlug);
  if (!wall) notFound();
  const { snapshot } = wall;
  return (
    <main
      className="grid content-start gap-4 bg-background p-3 text-foreground sm:p-4"
      style={themeStyleOf(wallTheme(snapshot.theme))}
    >
      <EmbedFrame />
      {snapshot.state === "open" ? <WallBeacon wallSlug={wall.wallSlug} /> : null}
      <WallView wall={snapshot} photos={wallPhotosPath(wall.wallSlug)} />
      {snapshot.badge ? <MadeWith href={badgeLink()} /> : null}
    </main>
  );
}
