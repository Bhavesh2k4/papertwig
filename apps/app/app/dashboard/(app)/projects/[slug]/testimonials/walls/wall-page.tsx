import { pagesHost } from "@papertwig/core";
import {
  WALL_ERRORS,
  WALLS_PER_PROJECT,
  wallPath,
  wallSnippet,
} from "@papertwig/core/testimonial-wall";
import { approvedTags, getWall, listWalls, wallChoices } from "@papertwig/db/testimonial-wall";
import { viewsOfWall } from "@papertwig/db/wall-stats";
import { ArrowLeftIcon, ExternalLinkIcon } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pagesSite } from "@/lib/server.ts";
import { CopyButton } from "../../../../../copy-button";
import { projectHref } from "../../../../../nav";
import { PageFrame } from "../../../../../page-frame";
import { withProject } from "../../../../../project-context";
import { WallForm } from "./wall-form";
import { DeleteWall } from "./wall-parts";

// A testimonial wall's settings page (Phase 8 slice 7), new or existing: walls/new and
// walls/[wallId] both render this. Another workspace's wall is not found. An existing wall
// adds its address, its embed snippet (the loader, apps/widget), its views over the last 7
// and 30 days (Phase 8 exit gate) and Delete. "Open the wall" goes through the signed open
// route ([wallId]/open), so the owner's own visit is not counted.

const number = new Intl.NumberFormat("en-GB");

export async function WallEditorPage({
  slug,
  wallId,
  justSaved,
}: {
  slug: string;
  wallId: string | null;
  justSaved: boolean;
}) {
  const { project, wall, choices, tags, full, views } = await withProject(
    slug,
    async ({ db, workspace, project }) => {
      const wall = wallId ? await getWall(workspace.id, db, project.id, wallId) : null;
      if (wallId && !wall) notFound();
      const walls = wallId ? [] : await listWalls(workspace.id, db, project.id);
      return {
        project,
        wall,
        choices: await wallChoices(workspace.id, db, project.id, wall?.picked ?? []),
        tags: await approvedTags(workspace.id, db, project.id),
        full: walls.length >= WALLS_PER_PROJECT,
        views: wall ? await viewsOfWall(workspace.id, db, wall.id) : null,
      };
    },
  );
  const site = pagesSite();
  const origin = `${site.protocol}//${pagesHost(site, project.slug)}`;
  const base = projectHref(project.slug, "/testimonials");
  const wallUrl = wall ? `${origin}${wallPath(wall.slug)}` : null;
  const snippet = wall ? wallSnippet(origin, wall.slug) : null;

  return (
    <PageFrame>
      <div data-tool="testimonials" className="grid max-w-3xl gap-6">
        <Link
          href={`${base}/walls`}
          className="inline-flex items-center gap-1.5 justify-self-start rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeftIcon aria-hidden className="size-4" />
          All walls
        </Link>
        <section
          aria-labelledby="wall-heading"
          className="grid gap-5 rounded-xl border border-border bg-card p-[18px]"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="wall-heading" className="text-lg font-semibold">
              {wall ? "Edit wall" : "New wall"}
            </h2>
            {wall ? (
              <a
                href={`${base}/walls/${wall.id}/open`}
                target="_blank"
                rel="noopener"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-sm text-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ExternalLinkIcon aria-hidden className="size-4" />
                Open the wall<span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : null}
          </div>
          {full ? (
            <p role="status" className="text-sm text-muted-foreground">
              {WALL_ERRORS.full}
            </p>
          ) : (
            <WallForm
              key={wall?.id ?? "new"}
              projectId={project.id}
              projectSlug={project.slug}
              wallsUrl={`${pagesHost(site, project.slug)}/testimonials/`}
              wall={wall}
              justSaved={justSaved}
              choices={choices}
              tags={tags}
            />
          )}
        </section>

        {wall && snippet && wallUrl ? (
          <section
            aria-labelledby="embed-heading"
            className="grid gap-3 rounded-xl border border-border bg-card p-[18px]"
          >
            <h2 id="embed-heading" className="font-semibold">
              Put it on your site
            </h2>
            <p className="text-sm text-muted-foreground">
              Paste this where the wall should show. It fits the width of its place and grows to its
              height.
            </p>
            <div className="flex min-w-0 items-start gap-1 rounded-lg border border-border bg-muted/50 p-3">
              <pre className="min-w-0 flex-1 overflow-x-auto font-mono text-[0.8125rem] whitespace-pre">
                {snippet}
              </pre>
              <CopyButton value={snippet} label="Copy the embed snippet" />
            </div>
            <p className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
              <span className="min-w-0 truncate font-mono text-[0.8125rem]">{wallUrl}</span>
              <CopyButton value={wallUrl} label="Copy the wall's link" />
            </p>
          </section>
        ) : null}

        {views ? (
          <section
            aria-labelledby="views-heading"
            className="grid gap-3 rounded-xl border border-border bg-card p-[18px]"
          >
            <h2 id="views-heading" className="font-semibold">
              Views
            </h2>
            <dl className="grid grid-cols-2 gap-3 sm:max-w-sm">
              <div className="grid gap-0.5">
                <dt className="text-sm text-muted-foreground">Last 7 days</dt>
                <dd className="text-2xl font-semibold tabular-nums">{number.format(views.week)}</dd>
              </div>
              <div className="grid gap-0.5">
                <dt className="text-sm text-muted-foreground">Last 30 days</dt>
                <dd className="text-2xl font-semibold tabular-nums">
                  {number.format(views.month)}
                </dd>
              </div>
            </dl>
            <p className="text-sm text-muted-foreground">
              Its page and its embed alike. Updated about once an hour; days run in UTC. Figures are
              approximate, and your own visits from Open the wall are not counted.
            </p>
          </section>
        ) : null}

        {wall ? (
          <div className="justify-self-start">
            <DeleteWall projectId={project.id} projectSlug={project.slug} wallId={wall.id} />
          </div>
        ) : null}
      </div>
    </PageFrame>
  );
}
