import { LAYOUT_NAMES, WALLS_PER_PROJECT, wallPath } from "@papertwig/core/testimonial-wall";
import { listWalls } from "@papertwig/db/testimonial-wall";
import { wallViews } from "@papertwig/db/wall-stats";
import { buttonVariants } from "@papertwig/ui/components/button";
import { PlantMark, plantOfTool } from "@papertwig/ui/marks";
import { ExternalLinkIcon, PlusIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { projectHref } from "../../../../../nav";
import { PageFrame } from "../../../../../page-frame";
import { withProject } from "../../../../../project-context";
import { TestimonialsNav } from "../testimonials-nav";

export const metadata: Metadata = { title: "Walls · Dandelion Testimonials" };
export const dynamic = "force-dynamic";

// A project's testimonial walls (Phase 8 slice 7): each with its layout and public address,
// and New wall while the project has fewer than WALLS_PER_PROJECT. Owner and members alike.
// Each shows its views over the last 30 days (Phase 8 exit gate; db wall-stats.ts).

const number = new Intl.NumberFormat("en-GB");
const viewsOf = (n: number) => `${number.format(n)} ${n === 1 ? "view" : "views"} in 30 days`;

export default async function WallsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const deleted = (await searchParams).deleted === "1";
  const { project, walls, views } = await withProject(slug, async ({ db, workspace, project }) => {
    const walls = await listWalls(workspace.id, db, project.id);
    const today = new Date().toISOString().slice(0, 10);
    const ids = walls.map((w) => w.id);
    return { project, walls, views: await wallViews(workspace.id, db, ids, today) };
  });
  const base = projectHref(project.slug, "/testimonials");
  const full = walls.length >= WALLS_PER_PROJECT;
  const newWall = full ? null : (
    <Link href={`${base}/walls/new`} className={buttonVariants({ size: "sm" })}>
      <PlusIcon aria-hidden />
      New wall
    </Link>
  );

  return (
    <PageFrame actions={walls.length > 0 ? newWall : null}>
      <div data-tool="testimonials" className="grid gap-6">
        <TestimonialsNav base={base} current="walls" />
        <p role="status" className="text-sm text-muted-foreground empty:hidden">
          {deleted ? "Wall deleted." : ""}
        </p>
        {walls.length === 0 ? (
          <div className="mt-8 mb-4 flex flex-col items-center text-center">
            <PlantMark plant={plantOfTool.testimonials} size={128} />
            <h2 className="mt-5 font-display text-2xl font-extrabold tracking-[-0.03em]">
              No walls yet
            </h2>
            <p className="mt-2 max-w-sm text-sm text-pretty text-muted-foreground">
              A wall shows your approved testimonials on its own page, or on your site with a
              snippet: as a grid, a carousel or a single card.
            </p>
            <div className="mt-6">{newWall}</div>
          </div>
        ) : (
          <section aria-labelledby="walls-heading" className="grid gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="walls-heading" className="font-semibold">
                Walls
              </h2>
              <p className="text-sm text-muted-foreground">
                {walls.length} of {WALLS_PER_PROJECT}
                {full ? ". Delete one to add another." : ""}
              </p>
            </div>
            <ul className="grid divide-y divide-divider rounded-xl border border-border bg-card">
              {walls.map((w) => {
                return (
                  <li
                    key={w.id}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-[18px] py-3"
                  >
                    <div className="grid min-w-0 gap-0.5">
                      <Link
                        href={`${base}/walls/${w.id}`}
                        className="rounded-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {w.name}
                      </Link>
                      <span className="truncate font-mono text-[0.8125rem] text-muted-foreground">
                        {LAYOUT_NAMES[w.layout]} · {wallPath(w.slug)}
                      </span>
                      <span className="text-[0.8125rem] text-muted-foreground">
                        {viewsOf(views[w.id]?.month ?? 0)}
                      </span>
                    </div>
                    <a
                      href={`${base}/walls/${w.id}/open`}
                      target="_blank"
                      rel="noopener"
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-sm text-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <ExternalLinkIcon aria-hidden className="size-4" />
                      Open<span className="sr-only"> {w.name} (opens in a new tab)</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </PageFrame>
  );
}
