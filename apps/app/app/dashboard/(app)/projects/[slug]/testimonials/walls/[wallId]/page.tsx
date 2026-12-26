import { pagesHost } from "@papertwig/core";
import { PLANS } from "@papertwig/core/plans";
import { approvedTags, getWall, wallChoices } from "@papertwig/db/testimonial-wall";
import { wallViews } from "@papertwig/db/wall-stats";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { pagesSite } from "@/lib/server.ts";
import { projectHref } from "../../../../../../nav";
import { PageFrame } from "../../../../../../page-frame";
import { withProject } from "../../../../../../project-context";
import { TestimonialsNav } from "../../testimonials-nav";
import { WallEditor } from "../wall-editor";

export const metadata: Metadata = { title: "Wall · Dandelion Testimonials" };
export const dynamic = "force-dynamic";

// One wall: its settings, and the wall itself beside them. Another workspace's is not found.
export default async function WallPage({
  params,
}: {
  params: Promise<{ slug: string; wallId: string }>;
}) {
  const { slug, wallId } = await params;
  const id = z.uuid().safeParse(wallId);
  if (!id.success) notFound();
  const { project, workspace, wall, choices, tags, views } = await withProject(
    slug,
    async ({ db, workspace, project }) => {
      const wall = await getWall(workspace.id, db, project.id, id.data);
      if (!wall) notFound();
      return {
        project,
        workspace,
        wall,
        choices: await wallChoices(workspace.id, db, project.id, wall.id),
        tags: await approvedTags(workspace.id, db, project.id),
        views: (await wallViews(workspace.id, db, [wall.id]))[wall.id] ?? 0,
      };
    },
  );
  const site = pagesSite();
  const base = projectHref(project.slug, "/testimonials");
  return (
    <PageFrame>
      <div data-tool="testimonials" className="grid grid-cols-[minmax(0,1fr)] gap-6">
        <TestimonialsNav base={base} current="walls" />
        <WallEditor
          key={wall.id}
          project={{ id: project.id, slug: project.slug, name: project.name }}
          wallsHref={`${base}/walls`}
          origin={`${site.protocol}//${pagesHost(site, project.slug)}`}
          wall={wall}
          choices={choices}
          tags={tags}
          views={views}
          badge={!PLANS[workspace.plan].badgeRemovable}
        />
      </div>
    </PageFrame>
  );
}
