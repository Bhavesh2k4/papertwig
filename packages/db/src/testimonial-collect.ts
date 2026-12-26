import {
  type CollectLogo,
  type CollectPage,
  collectPageOf,
  storedCollectPage,
} from "@papertwig/core/testimonial-collect";
import { and, eq } from "drizzle-orm";
import type { Db } from "./outbox.ts";
import { project } from "./schema/project.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for the page where customers leave a testimonial (Phase 10): its words,
// questions, theme and logo, on the project's row. What visitors get is public-testimonial.ts.

const own = (workspaceId: WorkspaceId, projectId: string) =>
  and(eq(project.workspaceId, workspaceId), eq(project.id, projectId));

export type CollectSettings = { open: boolean; page: CollectPage; logoId: string | null };

export async function collectSettings(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
): Promise<CollectSettings | null> {
  const [row] = await db
    .select({
      name: project.name,
      open: project.testimonialsOpen,
      page: project.collectPage,
      logo: project.collectLogo,
    })
    .from(project)
    .where(own(workspaceId, projectId));
  if (!row) return null;
  return {
    open: row.open,
    page: collectPageOf(row.page, row.name),
    logoId: row.logo?.id ?? null,
  };
}

/** Saves the page's words, questions and theme; false when there is no such project. */
export async function saveCollectPage(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  page: CollectPage,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ name: project.name })
      .from(project)
      .where(own(workspaceId, projectId))
      .for("update");
    if (!row) return false;
    await tx
      .update(project)
      .set({ collectPage: storedCollectPage(page, row.name) })
      .where(own(workspaceId, projectId));
    return true;
  });
}

/**
 * Sets the page's logo, or removes it with null, once its file is in R2. `old`: the file it
 * replaces, for the caller to delete. The plan is the caller's to check.
 */
export async function setCollectLogo(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  logo: CollectLogo | null,
): Promise<{ ok: true; old: string | null } | { ok: false }> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ logo: project.collectLogo })
      .from(project)
      .where(own(workspaceId, projectId))
      .for("update");
    if (!row) return { ok: false };
    await tx.update(project).set({ collectLogo: logo }).where(own(workspaceId, projectId));
    return { ok: true, old: row.logo?.id ?? null };
  });
}
