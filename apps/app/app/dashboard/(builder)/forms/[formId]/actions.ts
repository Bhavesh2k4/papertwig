"use server";

import { FORM_ERRORS } from "@papertwig/core";
import { hashPassword, PASSWORD_ERRORS, SetFormPasswordInput } from "@papertwig/core/form-password";
import { hasFeature } from "@papertwig/core/plans";
import { setFormPassword } from "@papertwig/db/form-password";
import { withWorkspace } from "@/lib/server.ts";

export type PasswordResult = { ok: true; hasPassword: boolean } | { ok: false; message: string };

/**
 * Sets or removes a form's password (builder refresh). It applies at once, not at publish:
 * the hash lives on the form row. Setting one needs the Starter plan or above; removing one
 * never does, so a downgraded workspace can still open its form. The password is never
 * logged.
 */
export async function setPasswordAction(input: unknown): Promise<PasswordResult> {
  return withWorkspace(async ({ db, workspace }): Promise<PasswordResult> => {
    const parsed = SetFormPasswordInput.safeParse(input);
    if (!parsed.success) {
      return { ok: false, message: parsed.error.issues[0]?.message ?? FORM_ERRORS.invalid };
    }
    const { id, password } = parsed.data;
    if (password !== null && !hasFeature(workspace.plan, "password")) {
      return { ok: false, message: PASSWORD_ERRORS.plan };
    }
    const hash = password === null ? null : await hashPassword(password);
    const result = await setFormPassword(workspace.id, db, id, hash);
    if (!result.ok) return { ok: false, message: FORM_ERRORS.notFound };
    return { ok: true, hasPassword: hash !== null };
  });
}
