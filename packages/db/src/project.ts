import { and, asc, eq } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import type { Db } from "./outbox.ts";
import { project } from "./schema/project.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for projects. Every function takes the workspace id first and scopes
// every statement by it, so a project id from another workspace reads as not found and
// changes nothing. Callers validate input with the core schemas; the database checks the
// slug format again.

export type Project = { id: string; name: string; slug: string; createdAt: Date };

export type CreateProjectResult =
  | { ok: true; project: Project }
  | { ok: false; error: "slug_taken" };
export type ChangeProjectResult = { ok: true } | { ok: false; error: "not_found" };

const columns = {
  id: project.id,
  name: project.name,
  slug: project.slug,
  createdAt: project.createdAt,
};

export async function listProjects(workspaceId: WorkspaceId, db: Db): Promise<Project[]> {
  return db
    .select(columns)
    .from(project)
    .where(eq(project.workspaceId, workspaceId))
    .orderBy(asc(project.createdAt), asc(project.id));
}

export async function getProject(
  workspaceId: WorkspaceId,
  db: Db,
  id: string,
): Promise<Project | null> {
  const [row] = await db
    .select(columns)
    .from(project)
    .where(and(eq(project.workspaceId, workspaceId), eq(project.id, id)));
  return row ?? null;
}

export async function createProject(
  workspaceId: WorkspaceId,
  db: Db,
  input: { name: string; slug: string },
): Promise<CreateProjectResult> {
  try {
    const [row] = await db
      .insert(project)
      .values({ id: uuidv7(), workspaceId, name: input.name, slug: input.slug })
      .returning(columns);
    if (!row) throw new Error("Project insert returned no row");
    return { ok: true, project: row };
  } catch (err) {
    // Checking first would race another workspace taking the same slug; the unique
    // constraint decides.
    if (isUniqueViolation(err, "project_slug_unique")) return { ok: false, error: "slug_taken" };
    throw err;
  }
}

export async function renameProject(
  workspaceId: WorkspaceId,
  db: Db,
  id: string,
  name: string,
): Promise<ChangeProjectResult> {
  const rows = await db
    .update(project)
    .set({ name })
    .where(and(eq(project.workspaceId, workspaceId), eq(project.id, id)))
    .returning({ id: project.id });
  return rows.length > 0 ? { ok: true } : { ok: false, error: "not_found" };
}

export async function deleteProject(
  workspaceId: WorkspaceId,
  db: Db,
  id: string,
): Promise<ChangeProjectResult> {
  const rows = await db
    .delete(project)
    .where(and(eq(project.workspaceId, workspaceId), eq(project.id, id)))
    .returning({ id: project.id });
  return rows.length > 0 ? { ok: true } : { ok: false, error: "not_found" };
}

// drizzle wraps the pg error; look through `cause` for Postgres's unique_violation.
function isUniqueViolation(err: unknown, constraint: string): boolean {
  for (let e: unknown = err; e instanceof Error; e = e.cause) {
    const pg = e as Error & { code?: unknown; constraint?: unknown };
    if (pg.code === "23505" && pg.constraint === constraint) return true;
  }
  return false;
}
