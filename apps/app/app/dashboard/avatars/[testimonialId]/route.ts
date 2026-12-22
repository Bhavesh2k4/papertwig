import { pagesHost, signFileLink } from "@papertwig/core";
import { findAvatarForLink } from "@papertwig/db/testimonial";
import { fileLinkKey, pagesSite, withWorkspace } from "@/lib/server.ts";

// GET /dashboard/avatars/<testimonial id>: a testimonial's avatar for the signed-in owner or
// member (Phase 8 slice 1), as /dashboard/files does for uploads: checks the workspace has
// it, then sends the browser to the pages domain with a link that works for five minutes.
// Avatars are never served from the app's domain.
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const notFound = () =>
  new Response("File not found.", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ testimonialId: string }> },
): Promise<Response> {
  const { testimonialId } = await params;
  if (!UUID.test(testimonialId)) return notFound();
  const target = await withWorkspace(({ db, workspace }) =>
    findAvatarForLink(workspace.id, db, testimonialId),
  );
  if (!target) return notFound();
  const { expires, sig } = await signFileLink(await fileLinkKey(), target.id, new Date());
  const site = pagesSite();
  const query = new URLSearchParams({ expires: String(expires), sig });
  const url = `${site.protocol}//${pagesHost(site, target.projectSlug)}/files/avatar/${target.id}?${query}`;
  return new Response(null, {
    status: 303,
    // The link is in the Location header: keep it out of every cache and referrer.
    headers: { location: url, "cache-control": "no-store", "referrer-policy": "no-referrer" },
  });
}
