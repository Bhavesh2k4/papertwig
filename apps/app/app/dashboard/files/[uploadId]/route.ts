import { pagesHost, signFileLink } from "@papertwig/core";
import { findUploadForLink } from "@papertwig/db/upload";
import { fileLinkKey, pagesSite, withWorkspace } from "@/lib/server.ts";

// GET /dashboard/files/<upload id>: opens a stored file for its owner (Phase 3 slice 6;
// ARCHITECTURE.md, Upload). Checks the signed-in user's workspace owns the upload, then
// sends the browser to the pages domain with a link that works for five minutes. Files are
// never served from the app's domain, and the app's session never reaches the pages one.
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const notFound = () =>
  new Response("File not found.", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ uploadId: string }> },
): Promise<Response> {
  const { uploadId } = await params;
  if (!UUID.test(uploadId)) return notFound();
  const target = await withWorkspace(({ db, workspace }) =>
    findUploadForLink(workspace.id, db, uploadId),
  );
  if (!target) return notFound();
  const { expires, sig } = await signFileLink(await fileLinkKey(), target.id, new Date());
  const site = pagesSite();
  const query = new URLSearchParams({ expires: String(expires), sig });
  const url = `${site.protocol}//${pagesHost(site, target.projectSlug)}/files/${target.id}?${query}`;
  return new Response(null, {
    status: 303,
    // The link is in the Location header: keep it out of every cache and referrer.
    headers: { location: url, "cache-control": "no-store", "referrer-policy": "no-referrer" },
  });
}
