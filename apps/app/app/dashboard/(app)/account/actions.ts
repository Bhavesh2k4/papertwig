"use server";

import { disconnect, isConnected, setConnectionWorkspaces } from "@papertwig/db/mcp";
import { log } from "@papertwig/platform/log";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withWorkspace } from "@/lib/server.ts";
import type { FormState } from "../../form-state.ts";

// Connected AI apps (Phase 8b slice 1). Each action authorises itself through the session;
// every change is to the signed-in person's own connection, found by their user id and the
// app's client id, so a client id from the form reaches nobody else's rows.

const ClientId = z.string().min(1).max(2048);

const ERRORS = {
  none: "Tick at least one workspace, or disconnect the app.",
  not_allowed: "One of those workspaces can’t be connected. Tick only ones on Starter or Pro.",
  gone: "This app is no longer connected.",
} as const;

export async function saveConnectionWorkspacesAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const clientId = ClientId.safeParse(formData.get("clientId"));
  const workspaces = z
    .array(z.string().min(1).max(100))
    .max(50)
    .safeParse(formData.getAll("workspace"));
  if (!clientId.success || !workspaces.success) return { status: "error", message: ERRORS.none };
  return withWorkspace(async ({ db, userId }) => {
    if (!(await isConnected(db, userId, clientId.data))) {
      return { status: "error", message: ERRORS.gone };
    }
    const saved = await setConnectionWorkspaces(db, userId, clientId.data, workspaces.data);
    if (!saved.ok) return { status: "error", message: ERRORS[saved.error] };
    log.info("mcp.workspaces_changed", { workspaces: workspaces.data.length });
    revalidatePath("/dashboard/account");
    return { status: "done" };
  });
}

export async function disconnectAppAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const clientId = ClientId.safeParse(formData.get("clientId"));
  if (!clientId.success) return { status: "error", message: ERRORS.gone };
  return withWorkspace(async ({ db, userId }) => {
    await disconnect(db, userId, clientId.data);
    log.info("mcp.disconnected", {});
    revalidatePath("/dashboard/account");
    return { status: "done" };
  });
}
