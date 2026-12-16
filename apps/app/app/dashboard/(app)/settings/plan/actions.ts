"use server";

import { syncSubscription } from "@papertwig/billing/webhook";
import { webhookStore } from "@papertwig/billing/webhook-store";
import {
  getBillingCustomer,
  getSubscriptionDetails,
  getSubscriptionPlan,
  saveBillingCustomer,
} from "@papertwig/db/billing";
import { revalidatePath } from "next/cache";
import { type BillingDeps, openPortal, startCheckout } from "@/lib/billing/checkout.ts";
import {
  keepCurrentPlan,
  keepPlan,
  longDate,
  type ManageDeps,
  type ManageResult,
  previewSwitch,
  switchPlan,
} from "@/lib/billing/manage.ts";
import { appOrigin, billing, type WorkspaceContext, withWorkspace } from "@/lib/server.ts";
import type { BillingState, ManageState, PreviewState } from "./billing-state.ts";

// Upgrade, Manage billing, and a subscriber's switch or keep. Each action authorises itself: withWorkspace reads this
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

// A subscriber's changes (Phase 6 slice 4). After each, the subscription is read again from
// the provider and saved in this request's database connection, under the same lock as a
// webhook, so the page shows the change at once.

function manageDeps({ db, workspace, user }: WorkspaceContext): ManageDeps {
  return {
    provider: billing(),
    workspace,
    subscription: () => getSubscriptionDetails(user.id, db),
    sync: (provider, id, pending) =>
      syncSubscription(
        {
          provider,
          transaction: (work) => db.transaction((tx) => work(webhookStore(tx, provider.name))),
        },
        id,
        pending,
      ),
    now: () => new Date(),
  };
}

function manageState(result: ManageResult): ManageState {
  if (!result.ok) return { status: "error", message: result.message };
  revalidatePath("/dashboard", "layout");
  return { status: "done", message: result.message };
}

/** What switching to this plan and interval would charge, or when it would apply. */
export async function previewSwitchAction(plan: string, interval: string): Promise<PreviewState> {
  return withWorkspace(async (ctx) => {
    const preview = await previewSwitch(manageDeps(ctx), { plan, interval });
    if (!preview.ok) return { status: "error", message: preview.message };
    return preview.kind === "now"
      ? { status: "now", amount: preview.amount }
      : { status: "period_end", at: longDate(preview.at) };
  });
}

export async function switchPlanAction(
  _prev: ManageState,
  formData: FormData,
): Promise<ManageState> {
  const choice = { plan: field(formData, "plan"), interval: field(formData, "interval") };
  return withWorkspace(async (ctx) => manageState(await switchPlan(manageDeps(ctx), choice)));
}

/** Keeps the plan set to end ("plan"), or drops the switch waiting for the period's end. */
export async function keepAction(_prev: ManageState, formData: FormData): Promise<ManageState> {
  const keep = field(formData, "keep") === "plan" ? keepPlan : keepCurrentPlan;
  return withWorkspace(async (ctx) => manageState(await keep(manageDeps(ctx))));
}
