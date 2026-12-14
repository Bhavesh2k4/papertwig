import type { QrStyle } from "@papertwig/core/qr-rules";
import { and, eq } from "drizzle-orm";
import type { Db } from "./outbox.ts";
import { form } from "./schema/form.ts";
import { upload } from "./schema/upload.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for a form's QR code design (Phase 5 slice 5). The caller checks the
// style (core QrStyle) and the plan; this checks the logo is one of the form's own pictures
// and stores it. Not versioned: it applies at once, like the password.

export type SaveQrStyleResult = { ok: true } | { ok: false; error: "not_found" | "logo" };

/** The saved design, or null for none; undefined when the form is not found. */
export async function getQrStyle(
  workspaceId: WorkspaceId,
  db: Db,
  id: string,
): Promise<unknown | undefined> {
  const [row] = await db
    .select({ qrStyle: form.qrStyle })
    .from(form)
    .where(and(eq(form.workspaceId, workspaceId), eq(form.id, id)));
  return row ? row.qrStyle : undefined;
}

/**
 * Saves the design, or removes it with null. A logo must be this form's own picture.
 * Checked before the update without a transaction: pictures go only with their form, so
 * one found here is still there when the row changes.
 */
export async function saveQrStyle(
  workspaceId: WorkspaceId,
  db: Db,
  id: string,
  style: QrStyle | null,
): Promise<SaveQrStyleResult> {
  if (style?.logoId) {
    const [own] = await db
      .select({ id: upload.id })
      .from(upload)
      .where(
        and(
          eq(upload.workspaceId, workspaceId),
          eq(upload.formId, id),
          eq(upload.id, style.logoId),
          eq(upload.purpose, "picture"),
        ),
      );
    if (!own) return { ok: false, error: "logo" };
  }
  const rows = await db
    .update(form)
    .set({ qrStyle: style })
    .where(and(eq(form.workspaceId, workspaceId), eq(form.id, id)))
    .returning({ id: form.id });
  return rows.length === 1 ? { ok: true } : { ok: false, error: "not_found" };
}
