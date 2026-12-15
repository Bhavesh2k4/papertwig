import { getForm } from "@papertwig/db/form";
import { redirect } from "next/navigation";
import { withWorkspace } from "@/lib/server.ts";
import { projectHref } from "../../nav";
import { redirectToProject } from "../../project-context";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Forms live under their project now. `?form=<id>` (the builder's back arrow) opens that
// form's project, if it is in the caller's workspace; anything else opens the current
// project's forms, keeping the query (?new=1).
export async function GET(request: Request): Promise<never> {
  const query = new URL(request.url).searchParams;
  const id = query.get("form");
  query.delete("form");
  if (id && UUID.test(id)) {
    const slug = await withWorkspace(
      async ({ db, workspace }) => (await getForm(workspace.id, db, id))?.projectSlug ?? null,
    );
    if (slug) redirect(projectHref(slug, "/forms"));
  }
  return redirectToProject("/forms", query);
}
