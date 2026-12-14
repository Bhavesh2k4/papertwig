import { FormId, formUrl, pagesHost } from "@papertwig/core";
import { signSelfLink } from "@papertwig/core/self-visit";
import { getForm } from "@papertwig/db/form";
import { pagesSite, selfVisitKey, withWorkspace } from "@/lib/server.ts";

// The dashboard's "open the live page" links (Phase 5 slice 7). The app's session never
// reaches the pages hosts, so this signs a five-minute link for the signed-in member's
// workspace; the pages Worker's /api/self checks it, sets a cookie that keeps this
// browser's visits out of the form's analytics, and sends it on to the form. A draft, or a
// missing key, goes straight to the form's address. Another workspace's form is a 404.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ formId: string }> },
): Promise<Response> {
  const parsed = FormId.safeParse((await params).formId);
  if (!parsed.success) return new Response("Not found", { status: 404 });
  return withWorkspace(async ({ db, workspace }) => {
    const form = await getForm(workspace.id, db, parsed.data);
    if (!form) return new Response("Not found", { status: 404 });
    const site = pagesSite();
    const key = form.published ? await selfVisitKey() : null;
    let location = formUrl(site, form.projectSlug, form.slug);
    if (key) {
      const { expires, sig } = await signSelfLink(key, workspace.id, new Date());
      const query = new URLSearchParams({ form: form.slug, expires: String(expires), sig });
      location = `${site.protocol}//${pagesHost(site, form.projectSlug)}/api/self?${query}`;
    }
    return new Response(null, {
      status: 303,
      headers: { location, "cache-control": "no-store", "referrer-policy": "no-referrer" },
    });
  });
}
