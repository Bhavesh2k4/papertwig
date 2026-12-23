import { jsonLd, wallReviews, wallTheme } from "@papertwig/core/testimonial-wall";
import { MadeWith } from "@papertwig/ui/form";
import { themeStyleOf } from "@papertwig/ui/form-theme";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { badgeLink } from "@/lib/server.ts";
import { WallBeacon } from "../wall-beacon";
import { loadRequestWall } from "../wall-data";
import { WallView } from "../wall-view";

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
    <main
      className="flex min-h-dvh flex-col bg-background text-foreground"
      style={themeStyleOf(wallTheme(snapshot.theme))}
    >
      {reviews ? (
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON with `<` escaped (core jsonLd)
          dangerouslySetInnerHTML={{ __html: jsonLd(reviews) }}
        />
      ) : null}
      <div className="mx-auto grid w-full max-w-[1120px] flex-1 content-start gap-8 px-4 py-10 sm:px-6 sm:py-14">
        <header className="grid gap-2">
          <p className="text-sm font-medium text-muted-foreground">{snapshot.projectName}</p>
          <h1 className="text-[1.75rem] leading-tight font-medium tracking-[-0.015em]">
            Testimonials
          </h1>
        </header>
        {snapshot.state === "open" ? <WallBeacon wallSlug={wall.wallSlug} /> : null}
        <WallView snapshot={snapshot} wallSlug={wall.wallSlug} />
      </div>
      {snapshot.badge ? (
        <div className="px-4 pb-4 sm:px-6 sm:pb-5">
          <MadeWith href={badgeLink()} />
        </div>
      ) : null}
    </main>
  );
}
