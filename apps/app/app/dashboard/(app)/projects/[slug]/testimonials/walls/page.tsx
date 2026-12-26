import { LAYOUT_NAMES, WALLS_PER_PROJECT } from "@papertwig/core/testimonial-wall";
import { listWalls } from "@papertwig/db/testimonial-wall";
import { wallViews } from "@papertwig/db/wall-stats";
import { PlantMark, plantOfTool } from "@papertwig/ui/marks";
import { ChevronRightIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { projectHref } from "../../../../../nav";
import { PageFrame } from "../../../../../page-frame";
import { withProject } from "../../../../../project-context";
import { TestimonialsNav } from "../testimonials-nav";
import { NewWall } from "./new-wall";
import { viewsText } from "./wall-looks";
import { WallPicture } from "./wall-picture";

export const metadata: Metadata = { title: "Walls · Dandelion Testimonials" };
export const dynamic = "force-dynamic";

type Listed = Awaited<ReturnType<typeof listWalls>>[number];

const shows = (w: Listed) => {
  const name = LAYOUT_NAMES[w.layout];
  if (w.cards === 0) return `${name}, nothing to show yet`;
  if (w.layout === "single") return name;
  return `${name}, ${w.cards} ${w.cards === 1 ? "testimonial" : "testimonials"}`;
};

// A project's walls (owner's pick, 2026-12-26): each as a small picture of itself, its name,
// what it shows and its views, opening its editor. Owner and members alike.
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
    const ids = walls.map((w) => w.id);
    return { project, walls, views: await wallViews(workspace.id, db, ids) };
  });
  const base = projectHref(project.slug, "/testimonials");
  const full = walls.length >= WALLS_PER_PROJECT;

  return (
    <PageFrame>
      <div data-tool="testimonials" className="grid grid-cols-[minmax(0,1fr)] gap-6">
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
              A wall shows your approved testimonials on its own page and on your site.
            </p>
            <div className="mt-6">
              <NewWall projectId={project.id} projectSlug={project.slug} />
            </div>
          </div>
        ) : (
          <section
            aria-label="Walls"
            className="overflow-clip rounded-sm border border-border bg-card"
          >
            <div className="flex min-h-12 items-stretch justify-between border-b border-border bg-background">
              <p className="flex items-center px-[18px] text-[0.8125rem] text-muted-foreground tabular-nums">
                {walls.length} of {WALLS_PER_PROJECT} walls
                {full ? ". Delete one to add another." : ""}
              </p>
              {full ? null : <NewWall projectId={project.id} projectSlug={project.slug} strip />}
            </div>
            <ul className="m-0 grid list-none divide-y divide-divider p-0">
              {walls.map((w) => (
                <li
                  key={w.id}
                  className="relative grid grid-cols-[132px_minmax(0,1fr)_auto] items-center gap-5 px-[18px] py-3.5 hover:bg-background max-sm:grid-cols-[96px_minmax(0,1fr)_auto] max-sm:gap-4"
                >
                  <WallPicture
                    layout={w.layout}
                    theme={w.theme}
                    className="h-20 rounded-sm border border-border max-sm:h-16"
                  />
                  <div className="grid min-w-0 gap-0.5 sm:flex sm:items-center sm:justify-between sm:gap-5">
                    <div className="grid min-w-0 gap-0.5">
                      <Link
                        href={`${base}/walls/${w.id}`}
                        className="truncate font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                      >
                        {w.name}
                      </Link>
                      <p className="truncate text-[0.8125rem] text-muted-foreground">{shows(w)}</p>
                    </div>
                    <p className="shrink-0 text-[0.8125rem] text-muted-foreground tabular-nums">
                      {viewsText(views[w.id] ?? 0)}
                    </p>
                  </div>
                  <ChevronRightIcon aria-hidden className="size-4 text-subtle-foreground" />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </PageFrame>
  );
}
