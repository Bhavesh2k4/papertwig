import { can, type PlanKey } from "@papertwig/core";
import { and, asc, count, eq, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { inAccountOf, lockAccount } from "./account.ts";
import { queueDomainCleanup } from "./custom-domain.ts";
import { lockForms, queueFormCleanup } from "./form.ts";
import type { Db } from "./outbox.ts";
import {
  boardSlugs,
  queueAccountBoards,
  queueBoardDelete,
  queueBoardSnapshots,
} from "./public-board.ts";
import { customDomain } from "./schema/custom-domain.ts";
import { board } from "./schema/feedback.ts";
import { form } from "./schema/form.ts";
import { project, projectStar } from "./schema/project.ts";
import { testimonialWall } from "./schema/testimonial.ts";
import type { WorkspaceId } from "./tenant.ts";
import { queueAvatarsDelete } from "./testimonial.ts";
import {
  projectsWithWalls,
  queueAccountWalls,
  queueProjectWalls,
  queueWallsDelete,
} from "./wall-build.ts";
import { deleteWallStats } from "./wall-stats.ts";

// Tenant repository for projects. Every function takes the workspace id first and scopes
// every statement by it, so a project id from another workspace reads as not found and
// changes nothing. Callers validate input with the core schemas; the database checks the
// slug format again.

export type Project = { id: string; name: string; slug: string; createdAt: Date };

export type CreateProjectResult =
  | { ok: true; project: Project }
  | { ok: false; error: "slug_taken" }
  | { ok: false; error: "limit_reached"; limit: number };
export type ChangeProjectResult = { ok: true } | { ok: false; error: "not_found" };
/** `jobIds`: the board's and walls' rebuilds to enqueue; none when it has neither. */
export type RenameProjectResult =
  | { ok: true; jobIds: string[] }
  | { ok: false; error: "not_found" };
/** `jobIds`: outbox rows to enqueue (KV copies and stored files to remove); often none. */
export type DeleteProjectResult =
  | { ok: true; jobIds: string[] }
  | { ok: false; error: "not_found" };

export { olderProjects } from "./project-order.ts";

import { olderProjects } from "./project-order.ts";

const columns = {
  id: project.id,
  name: project.name,
  slug: project.slug,
  createdAt: project.createdAt,
};

/**
 * The workspace's projects, oldest first, each with how many of its account's projects are
 * older (core isLocked: past the plan's limit the newest are locked, across all of the
 * owner's workspaces; Phase 6b slice 1).
 */
export async function listProjects(
  workspaceId: WorkspaceId,
  db: Db,
): Promise<(Project & { older: number })[]> {
  return db
    .select({ ...columns, older: olderProjects })
    .from(project)
    .where(eq(project.workspaceId, workspaceId))
    .orderBy(asc(project.createdAt), asc(project.id));
}

/** Projects in all of the account's workspaces, for the plan's limit. */
export async function accountProjectCount(workspaceId: WorkspaceId, db: Db): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(project)
    .where(inAccountOf(project.workspaceId, workspaceId));
  return row?.n ?? 0;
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

/** A project by its address. Slugs are unique everywhere; another workspace's reads as none. */
export async function getProjectBySlug(
  workspaceId: WorkspaceId,
  db: Db,
  slug: string,
): Promise<Project | null> {
  const [row] = await db
    .select(columns)
    .from(project)
    .where(and(eq(project.workspaceId, workspaceId), eq(project.slug, slug)));
  return row ?? null;
}

/** The ids of the projects this person starred in this workspace, oldest star first. */
export async function listStarredProjectIds(
  workspaceId: WorkspaceId,
  db: Db,
  userId: string,
): Promise<string[]> {
  const rows = await db
    .select({ id: projectStar.projectId })
    .from(projectStar)
    .where(and(eq(projectStar.workspaceId, workspaceId), eq(projectStar.userId, userId)))
    .orderBy(asc(projectStar.createdAt), asc(projectStar.projectId));
  return rows.map((r) => r.id);
}

/**
 * Stars or unstars a project for one person. Starring twice keeps one star. A project of
 * another workspace is not found: the insert reads the project inside this workspace.
 */
export async function setProjectStar(
  workspaceId: WorkspaceId,
  db: Db,
  userId: string,
  projectId: string,
  starred: boolean,
): Promise<ChangeProjectResult> {
  const found = await getProject(workspaceId, db, projectId);
  if (!found) return { ok: false, error: "not_found" };
  if (starred) {
    await db
      .insert(projectStar)
      .values({ workspaceId, userId, projectId })
      .onConflictDoNothing({ target: [projectStar.userId, projectStar.projectId] });
  } else {
    await db
      .delete(projectStar)
      .where(
        and(
          eq(projectStar.workspaceId, workspaceId),
          eq(projectStar.userId, userId),
          eq(projectStar.projectId, projectId),
        ),
      );
  }
  return { ok: true };
}

// The plan's project limit is checked here, not only in the UI, across all of the
// account's workspaces. A per-account lock makes count-then-insert safe: two creates at
// once at the limit, in one workspace or two, make one project.
export async function createProject(
  workspaceId: WorkspaceId,
  db: Db,
  plan: PlanKey,
  input: { name: string; slug: string },
): Promise<CreateProjectResult> {
  try {
    return await db.transaction(async (tx): Promise<CreateProjectResult> => {
      await lockAccount(tx, workspaceId, "project.create");
      const [{ used } = { used: 0 }] = await tx
        .select({ used: count() })
        .from(project)
        .where(inAccountOf(project.workspaceId, workspaceId));
      const decision = can(plan, "project.create", used);
      if (!decision.ok) return { ok: false, error: "limit_reached", limit: decision.limit };
      const [row] = await tx
        .insert(project)
        .values({ id: uuidv7(), workspaceId, name: input.name, slug: input.slug })
        .returning(columns);
      if (!row) throw new Error("Project insert returned no row");
      return { ok: true, project: row };
    });
  } catch (err) {
    // Checking first would race another workspace taking the same slug; the unique
    // constraint decides.
    if (isUniqueViolation(err, "project_slug_unique")) return { ok: false, error: "slug_taken" };
    throw err;
  }
}

/**
 * Renames a project. Its board's and walls' public copies show the name (and the
 * changelog feed's title comes from the board's), so the same transaction queues their
 * rebuilds at once (`jobIds`, to enqueue); a project with neither queues nothing.
 */
export async function renameProject(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  id: string,
  name: string,
): Promise<RenameProjectResult> {
  return db.transaction(async (tx): Promise<RenameProjectResult> => {
    const rows = await tx
      .update(project)
      .set({ name })
      .where(and(eq(project.workspaceId, workspaceId), eq(project.id, id)))
      .returning({ id: project.id });
    if (rows.length === 0) return { ok: false, error: "not_found" };
    const boards = await queueBoardSnapshots(
      tx,
      key,
      and(eq(board.workspaceId, workspaceId), eq(board.projectId, id)) ?? sql`false`,
      { force: true },
    );
    const walls = await queueProjectWalls(tx, key, workspaceId, id);
    return { ok: true, jobIds: [...boards, ...walls] };
  });
}

// Deleting a project cascades to its forms, their versions and uploads, and its board. Their
// KV copies and files go by jobs (`jobIds`); the forms are locked first, as deleteForm does.
export async function deleteProject(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  id: string,
): Promise<DeleteProjectResult> {
  return db.transaction(async (tx): Promise<DeleteProjectResult> => {
    const forms = await lockForms(workspaceId, tx, eq(form.projectId, id));
    // A project of another workspace has no forms here, so no job is added for it.
    const jobIds = await queueFormCleanup(workspaceId, tx, key, forms);
    const avatars = await queueAvatarsDelete(workspaceId, tx, key, eq(project.id, id));
    if (avatars) jobIds.push(avatars);
    const domains = await queueDomainCleanup(workspaceId, tx, key, eq(customDomain.projectId, id));
    if (domains) jobIds.push(domains);
    const slugs = await boardSlugs(
      tx,
      and(eq(board.workspaceId, workspaceId), eq(board.projectId, id)) ?? sql`false`,
    );
    const boardJob = await queueBoardDelete(tx, key, workspaceId, slugs);
    if (boardJob) jobIds.push(boardJob);
    const wallsJob = await queueWallsDelete(tx, key, workspaceId, {
      projectSlugs: await projectsWithWalls(
        tx,
        and(eq(testimonialWall.workspaceId, workspaceId), eq(testimonialWall.projectId, id)) ??
          sql`false`,
      ),
    });
    if (wallsJob) jobIds.push(wallsJob);
    const walls = await tx
      .select({ id: testimonialWall.id })
      .from(testimonialWall)
      .where(and(eq(testimonialWall.workspaceId, workspaceId), eq(testimonialWall.projectId, id)));
    await deleteWallStats(
      workspaceId,
      tx,
      walls.map((w) => w.id),
    );
    const rows = await tx
      .delete(project)
      .where(and(eq(project.workspaceId, workspaceId), eq(project.id, id)))
      .returning({ id: project.id });
    if (rows.length === 0) return { ok: false, error: "not_found" };
    // One project fewer can unlock a newer one of the account: its board and walls show again.
    jobIds.push(...(await queueAccountBoards(tx, key, { workspaceId })));
    jobIds.push(...(await queueAccountWalls(tx, key, { workspaceId })));
    return { ok: true, jobIds };
  });
}

// drizzle wraps the pg error; look through `cause` for Postgres's unique_violation.
function isUniqueViolation(err: unknown, constraint: string): boolean {
  for (let e: unknown = err; e instanceof Error; e = e.cause) {
    const pg = e as Error & { code?: unknown; constraint?: unknown };
    if (pg.code === "23505" && pg.constraint === constraint) return true;
  }
  return false;
}
