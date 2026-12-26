import { type FormLook, THEMES_PER_WORKSPACE } from "@papertwig/core/form-look";
import { and, asc, count, eq } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import type { Db } from "./outbox.ts";
import { formTheme } from "./schema/form.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for a workspace's saved themes (Phase 10). The caller checks the look (core
// SaveThemeInput). A form copies a theme when it is picked, so these are never read by a page.

export type SavedTheme = { id: string; name: string; look: FormLook };

const columns = { id: formTheme.id, name: formTheme.name, look: formTheme.look };

/** Oldest first. */
export async function listThemes(workspaceId: WorkspaceId, db: Db): Promise<SavedTheme[]> {
  return db
    .select(columns)
    .from(formTheme)
    .where(eq(formTheme.workspaceId, workspaceId))
    .orderBy(asc(formTheme.createdAt), asc(formTheme.id));
}

/**
 * Null when the workspace has as many as it may keep. Two saves at the same moment can go one
 * over: the cap only keeps the list short.
 */
export async function saveTheme(
  workspaceId: WorkspaceId,
  db: Db,
  input: { name: string; look: FormLook },
): Promise<SavedTheme | null> {
  const [kept] = await db
    .select({ n: count() })
    .from(formTheme)
    .where(eq(formTheme.workspaceId, workspaceId));
  if ((kept?.n ?? 0) >= THEMES_PER_WORKSPACE) return null;
  const [row] = await db
    .insert(formTheme)
    .values({ id: uuidv7(), workspaceId, name: input.name, look: input.look })
    .returning(columns);
  return row ?? null;
}

export async function deleteTheme(workspaceId: WorkspaceId, db: Db, id: string): Promise<boolean> {
  const gone = await db
    .delete(formTheme)
    .where(and(eq(formTheme.workspaceId, workspaceId), eq(formTheme.id, id)))
    .returning({ id: formTheme.id });
  return gone.length === 1;
}
