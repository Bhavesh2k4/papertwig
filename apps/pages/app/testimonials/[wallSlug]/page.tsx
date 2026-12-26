import { jsonLd, wallPhotosPath, wallReviews } from "@papertwig/core/testimonial-wall";
import { WallPaper, WallView } from "@papertwig/ui/wall";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { badgeLink } from "@/lib/server.ts";
import { WallBeacon } from "../wall-beacon";
import { loadRequestWall } from "../wall-data";

export const dynamic = "force-dynamic";

// A testimonial wall at `<project>.<pages domain>/testimonials/<wall>` (Phase 8 slice 7), and
// on the project's custom domain: the wall's choice of approved testimonials in its layout
// and look, read from its KV copy (wall-data.ts), so a view queries no database. Review
// markup (schema.org JSON-LD) for search engines lists its rated testimonials.
// `testimonials` is a reserved form slug, so no form has this address.

type Props = { params: Promise<{ wallSlug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const wall = await loadRequestWall((await params).wallSlug);
  if (!wall) return { title: "Page not found" };
  const { snapshot } = wall;
  return {
    title: `Testimonials · ${snapshot.projectName}`,
    description: `What people say about ${snapshot.projectName}.`,
    ...(snapshot.state === "locked" ? { robots: { index: false } } : {}),
  };
}

export default async function WallPage({ params }: Props) {
  const wall = await loadRequestWall((await params).wallSlug);
  if (!wall) notFound();
  const { snapshot } = wall;
  const reviews =
    snapshot.state === "open" ? wallReviews(snapshot.projectName, snapshot.cards) : null;

  return (
    <main className="grid min-h-dvh">
      {reviews ? (
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON with `<` escaped (core jsonLd)
          dangerouslySetInnerHTML={{ __html: jsonLd(reviews) }}
        />
      ) : null}
      {snapshot.state === "open" ? <WallBeacon wallSlug={wall.wallSlug} /> : null}
      <WallPaper
        theme={snapshot.theme}
        projectName={snapshot.projectName}
        badge={snapshot.badge}
        badgeHref={badgeLink()}
        className="min-w-0"
      >
        <WallView wall={snapshot} photos={wallPhotosPath(wall.wallSlug)} />
      </WallPaper>
    </main>
  );
}
