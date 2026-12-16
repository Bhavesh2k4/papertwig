"use server";

import {
  getBillingCustomer,
  getSubscriptionPlan,
  saveBillingCustomer,
} from "@papertwig/db/billing";
import { type BillingDeps, openPortal, startCheckout } from "@/lib/billing/checkout.ts";
import { appOrigin, billing, type WorkspaceContext, withWorkspace } from "@/lib/server.ts";
import type { BillingState } from "./billing-state.ts";

// Upgrade and Manage billing. Each action authorises itself: withWorkspace reads this
// request's session, and the workspace, its plan and the person come from there. The
// person pays; their billing rows are found by their own id. The form
// sends only a plan and an interval. vinext refuses actions posted from another origin.

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function depsFor({ db, workspace, user }: WorkspaceContext): BillingDeps {
  return {
    provider: billing(),
    workspace,
    user,
    appOrigin: appOrigin(),
    subscription: () => getSubscriptionPlan(user.id, db),
    getCustomer: () => getBillingCustomer(user.id, db),
    saveCustomer: (customer) => saveBillingCustomer(user.id, db, customer),
  };
}

function stateOf(result: { ok: true; url: string } | { ok: false; message: string }): BillingState {
  return result.ok
    ? { status: "go", url: result.url }
    : { status: "error", message: result.message };
}

export async function startCheckoutAction(
  _prev: BillingState,
  formData: FormData,
): Promise<BillingState> {
  const choice = { plan: field(formData, "plan"), interval: field(formData, "interval") };
  return withWorkspace(async (ctx) => stateOf(await startCheckout(depsFor(ctx), choice)));
}

export async function openPortalAction(
  _prev: BillingState,
  _formData: FormData,
): Promise<BillingState> {
  return withWorkspace(async (ctx) => stateOf(await openPortal(depsFor(ctx))));
}
