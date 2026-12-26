"use server";

import { canManageWorkspace } from "@papertwig/core";
import { PAYMENT_ERRORS } from "@papertwig/core/purchase";
import { connectPayments, disconnectPayments } from "@papertwig/db/payment-connection";
import { log } from "@papertwig/platform/log";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { connectPaymentKey } from "@/lib/connect-payments.ts";
import {
  appOrigin,
  enqueue,
  nudgePurchases,
  outboxKey,
  webhookKey,
  withWorkspace,
} from "@/lib/server.ts";
import type { FormState } from "../../../../../form-state.ts";

// The payment provider behind "Verified purchase" (Phase 10): the owner's to connect and
// disconnect, as webhooks are. The key goes in and never comes back out (lib/connect-payments.ts).

export async function connectPaymentsAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const message = await withWorkspace(async ({ db, workspace }) => {
    if (!canManageWorkspace(workspace.role)) return PAYMENT_ERRORS.owner;
    return connectPaymentKey(
      {
        projectId: formData.get("projectId"),
        provider: formData.get("provider"),
        key: formData.get("key"),
      },
      {
        workspace,
        allowTest: new URL(appOrigin()).hostname === "localhost",
        fetch: (url, init) => fetch(url, init),
        save: async (projectId, connection) =>
          connectPayments(workspace.id, db, await webhookKey(), projectId, connection),
      },
    );
  });
  if (message) return { status: "error", message };
  await nudgePurchases();
  log.info("payments.connected", { projectId: String(formData.get("projectId")) });
  revalidatePath("/dashboard", "layout");
  return { status: "done" };
}

export async function disconnectPaymentsAction(projectId: unknown): Promise<FormState> {
  const id = z.uuid().safeParse(projectId);
  if (!id.success) return { status: "error", message: PAYMENT_ERRORS.notFound };
  return withWorkspace(async ({ db, workspace }): Promise<FormState> => {
    if (!canManageWorkspace(workspace.role))
      return { status: "error", message: PAYMENT_ERRORS.owner };
    const jobIds = await disconnectPayments(workspace.id, db, await outboxKey(), id.data);
    for (const jobId of jobIds) await enqueue(jobId);
    log.info("payments.disconnected", { projectId: id.data });
    revalidatePath("/dashboard", "layout");
    return { status: "done" };
  });
}
