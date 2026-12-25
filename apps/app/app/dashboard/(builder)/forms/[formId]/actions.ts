"use server";

import { canManageWorkspace, FORM_ERRORS, FormId, SaveThemeInput } from "@papertwig/core";
import { THEMES_PER_WORKSPACE } from "@papertwig/core/form-look";
import { hashPassword, SetFormPasswordInput } from "@papertwig/core/form-password";
import { checkQrSave } from "@papertwig/core/qr";
import { QR_ERRORS } from "@papertwig/core/qr-rules";
import { WebhookFormInput } from "@papertwig/core/webhook";
import { WEBHOOK_ERRORS } from "@papertwig/core/webhook-rules";
import { setFormPassword } from "@papertwig/db/form-password";
import { saveQrStyle } from "@papertwig/db/form-qr";
import { deleteTheme, type SavedTheme, saveTheme } from "@papertwig/db/form-theme";
import { setWebhookForm } from "@papertwig/db/webhook-forms";
import { revalidatePath } from "next/cache";
import { withWorkspace } from "@/lib/server.ts";

export type PasswordResult = { ok: true; hasPassword: boolean } | { ok: false; message: string };

/**
 * Sets or removes a form's password (builder refresh). It applies at once, not at publish:
 * the hash lives on the form row. The password is never logged.
 */
export async function setPasswordAction(input: unknown): Promise<PasswordResult> {
  return withWorkspace(async ({ db, workspace }): Promise<PasswordResult> => {
    const parsed = SetFormPasswordInput.safeParse(input);
    if (!parsed.success) {
      return { ok: false, message: parsed.error.issues[0]?.message ?? FORM_ERRORS.invalid };
    }
    const { id, password } = parsed.data;
    const hash = password === null ? null : await hashPassword(password);
    const result = await setFormPassword(workspace.id, db, id, hash);
    if (!result.ok) return { ok: false, message: FORM_ERRORS.notFound };
    return { ok: true, hasPassword: hash !== null };
  });
}

export type QrStyleResult = { ok: true } | { ok: false; message: string };

/**
 * Saves the Share tab's QR code design (Phase 5 slice 5), or clears it with null. It
 * applies at once, not at publish. A logo must be one of this form's own pictures (db
 * saveQrStyle).
 */
export async function saveQrStyleAction(input: unknown): Promise<QrStyleResult> {
  return withWorkspace(async ({ db, workspace }): Promise<QrStyleResult> => {
    const checked = checkQrSave(input);
    if (!checked.ok) return checked;
    const result = await saveQrStyle(workspace.id, db, checked.id, checked.style);
    if (result.ok) return { ok: true };
    return { ok: false, message: result.error === "logo" ? QR_ERRORS.logo : FORM_ERRORS.notFound };
  });
}

export type WebhookFormResult = { ok: true } | { ok: false; message: string };

/**
 * Includes this form in a webhook or leaves it out (Phase 5b), from the form's Settings.
 * Applies at once. Only the workspace owner changes webhooks.
 */
export async function setWebhookFormAction(input: unknown): Promise<WebhookFormResult> {
  return withWorkspace(async ({ db, workspace }): Promise<WebhookFormResult> => {
    if (!canManageWorkspace(workspace.role))
      return { ok: false, message: WEBHOOK_ERRORS.notAllowed };
    const parsed = WebhookFormInput.safeParse(input);
    if (!parsed.success) return { ok: false, message: WEBHOOK_ERRORS.notFound };
    const { id, formId, on } = parsed.data;
    if (!(await setWebhookForm(workspace.id, db, id, formId, on))) {
      return { ok: false, message: WEBHOOK_ERRORS.notFound };
    }
    revalidatePath("/dashboard/settings/webhooks");
    return { ok: true };
  });
}

export type SaveThemeResult = { ok: true; theme: SavedTheme } | { ok: false; message: string };

/** Keeps a form's look to use on the workspace's other forms (Phase 10). */
export async function saveThemeAction(input: unknown): Promise<SaveThemeResult> {
  return withWorkspace(async ({ db, workspace }): Promise<SaveThemeResult> => {
    const parsed = SaveThemeInput.safeParse(input);
    if (!parsed.success)
      return { ok: false, message: parsed.error.issues[0]?.message ?? FORM_ERRORS.invalid };
    const theme = await saveTheme(workspace.id, db, parsed.data);
    if (theme) return { ok: true, theme };
    return {
      ok: false,
      message: `You can keep ${THEMES_PER_WORKSPACE} themes. Delete one to save another.`,
    };
  });
}

/** Forms that use it keep their look. True when it is gone, by this or by someone else. */
export async function deleteThemeAction(input: unknown): Promise<boolean> {
  return withWorkspace(async ({ db, workspace }) => {
    // Any uuid: a theme's id has the same shape as a form's.
    const id = FormId.safeParse(input);
    if (!id.success) return false;
    await deleteTheme(workspace.id, db, id.data);
    return true;
  });
}
