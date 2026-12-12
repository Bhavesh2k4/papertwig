import { and, eq } from "drizzle-orm";
import type { Db } from "./outbox.ts";
import { form } from "./schema/form.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for a form's password (builder refresh, DECISIONS 2026-12-12). The
// caller hashes it (core form-password) and checks the plan; this stores the hash.

export type SetPasswordResult = { ok: true } | { ok: false; error: "not_found" };

/** Sets the form's password hash, or removes it with null. Applies at once. */
export async function setFormPassword(
  workspaceId: WorkspaceId,
  db: Db,
  id: string,
  passwordHash: string | null,
): Promise<SetPasswordResult> {
  const rows = await db
    .update(form)
    .set({ passwordHash })
    .where(and(eq(form.workspaceId, workspaceId), eq(form.id, id)))
    .returning({ id: form.id });
  return rows.length === 1 ? { ok: true } : { ok: false, error: "not_found" };
}
