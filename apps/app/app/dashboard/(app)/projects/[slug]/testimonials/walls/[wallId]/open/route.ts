import { pagesHost } from "@papertwig/core";
import { signSelfLink } from "@papertwig/core/self-visit";
import { wallPath } from "@papertwig/core/testimonial-wall";
import { getProjectBySlug } from "@papertwig/db/project";
import { getWall } from "@papertwig/db/testimonial-wall";
import { z } from "zod";
import { pagesSite, selfVisitKey, withWorkspace } from "@/lib/server.ts";

const NOT_FOUND = () => new Response("Not found", { status: 404 });

// The wall page's "Open the wall" (Phase 8 exit gate), as a form's open route does
// (forms/[formId]/open): signs a five-minute link for the signed-in member's workspace, so
// the pages Worker's /api/self keeps this browser's visits out of the wall's views, then
// sends it on to the wall. A missing key goes straight to the wall. Another workspace's
// project or wall is a 404.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string; wallId: string }> },
): Promise<Response> {
  const { slug, wallId } = await params;
  const id = z.uuid().safeParse(wallId);
  if (!id.success) return NOT_FOUND();
  return withWorkspace(async ({ db, workspace }) => {
    const project = await getProjectBySlug(workspace.id, db, slug);
    const wall = project ? await getWall(workspace.id, db, project.id, id.data) : null;
    if (!project || !wall) return NOT_FOUND();
    const site = pagesSite();
    const origin = `${site.protocol}//${pagesHost(site, project.slug)}`;
    const key = await selfVisitKey();
    let location = `${origin}${wallPath(wall.slug)}`;
    if (key) {
      const { expires, sig } = await signSelfLink(key, workspace.id, new Date());
      const query = new URLSearchParams({ wall: wall.slug, expires: String(expires), sig });
      location = `${origin}/api/self?${query}`;
    }
    return new Response(null, {
      status: 303,
      headers: { location, "cache-control": "no-store", "referrer-policy": "no-referrer" },
    });
  });
}
