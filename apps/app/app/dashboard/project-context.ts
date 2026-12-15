import { getProjectBySlug, listProjects, type Project } from "@papertwig/db/project";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { type WorkspaceContext, withWorkspace } from "@/lib/server.ts";
import { PROJECTS_HREF, type ProjectPage, parseRecent, projectHref, RECENT_COOKIE } from "./nav";

// Server helpers for pages under /dashboard/projects/<slug>. The project comes from the
// address and the caller's own workspace: another workspace's address is a 404, the same
// as one that does not exist (AGENTS.md: authorise inside every page).

export async function withProject<T>(
  slug: string,
  fn: (ctx: WorkspaceContext & { project: Project }) => Promise<T>,
): Promise<T> {
  return withWorkspace(async (ctx) => {
    const project = await getProjectBySlug(ctx.workspace.id, ctx.db, slug);
    if (!project) notFound();
    return fn({ ...ctx, project });
  });
}

/**
 * The project to open when a page names none: the one this browser opened last, else the
 * oldest. Null with no projects.
 */
export async function defaultProject(): Promise<Project | null> {
  const recent = parseRecent((await cookies()).get(RECENT_COOKIE)?.value);
  const projects = await withWorkspace(({ db, workspace }) => listProjects(workspace.id, db));
  for (const id of recent) {
    const p = projects.find((x) => x.id === id);
    if (p) return p;
  }
  return projects[0] ?? null;
}

/**
 * For the old routes (/dashboard, /dashboard/forms, ...), as route handlers so the answer is
 * a plain 307 (a page would stream the shell first and redirect in the browser): go to the
 * same page of the default project, keeping the query (?new=1 opens "New form" there).
 * With no project yet, to the projects page, which asks for the first one.
 */
export async function redirectToProject(
  path: ProjectPage["path"],
  query: URLSearchParams,
): Promise<never> {
  const project = await defaultProject();
  if (!project) redirect(PROJECTS_HREF);
  const q = query.toString();
  redirect(`${projectHref(project.slug, path)}${q ? `?${q}` : ""}`);
}
