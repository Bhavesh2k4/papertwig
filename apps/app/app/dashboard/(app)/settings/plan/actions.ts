"use server";

import { syncSubscription } from "@papertwig/billing/webhook";
import { webhookStore } from "@papertwig/billing/webhook-store";
import { BILLING_ERRORS } from "@papertwig/core/billing";
import type { ExtraKind } from "@papertwig/core/plans";
import {
  getBillingCustomer,
  getSubscriptionDetails,
  getSubscriptionPlan,
  saveBillingCustomer,
} from "@papertwig/db/billing";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { type BillingDeps, openPortal, startCheckout } from "@/lib/billing/checkout.ts";
import { type ExtrasDeps, previewExtras, setExtraCount } from "@/lib/billing/extras.ts";
import {
  keepCurrentPlan,
  keepPlan,
  longDate,
  type ManageDeps,
  type ManageResult,
  previewSwitch,
  switchPlan,
} from "@/lib/billing/manage.ts";
import {
  appOrigin,
  billing,
  outboxKey,
  sellsExtras,
  type WorkspaceContext,
  withWorkspace,
} from "@/lib/server.ts";
import type {
  BillingState,
  ExtrasPreviewState,
  ManageState,
  PreviewState,
} from "./billing-state.ts";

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
          transaction: async (work) => {
            const key = await outboxKey();
            return db.transaction((tx) => work(webhookStore(tx, provider.name, key)));
          },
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

// Extras (custom domains on Pro, slice 6; seats on Starter and Pro, Phase 6b slice 4): the
// number wanted, more now or fewer from the renewal. The form sends only the kind and that
// number, checked in lib/billing/extras.ts; the rest comes from the stored subscription.

const Kind = z.enum(["domains", "seats"]);

function extrasDeps(ctx: WorkspaceContext, kind: ExtraKind): ExtrasDeps {
  return { ...manageDeps(ctx), sellsExtras: sellsExtras(kind) };
}

/** What changing to this many extras costs, or when it applies. Changes nothing. */
export async function previewExtrasAction(
  kind: unknown,
  target: number,
): Promise<ExtrasPreviewState> {
  const parsed = Kind.safeParse(kind);
  if (!parsed.success) return { status: "error", message: BILLING_ERRORS.unavailable };
  return withWorkspace(async (ctx) => {
    const preview = await previewExtras(extrasDeps(ctx, parsed.data), parsed.data, target);
    if (!preview.ok) return { status: "error", message: preview.message };
    switch (preview.kind) {
      case "free":
        return {
          status: "free",
          more: preview.more,
          until: longDate(preview.until),
          price: preview.price,
        };
      case "now":
        return {
          status: "now",
          more: preview.more,
          amount: preview.amount,
          price: preview.price,
          period: preview.period,
        };
      case "fewer":
        return {
          status: "fewer",
          fewer: preview.fewer,
          at: preview.at ? longDate(preview.at) : null,
        };
      case "keep":
        return { status: "keep", count: preview.count };
    }
  });
}

export async function setExtrasAction(
  _prev: ManageState,
  formData: FormData,
): Promise<ManageState> {
  const kind = Kind.safeParse(field(formData, "kind"));
  if (!kind.success) return { status: "error", message: BILLING_ERRORS.unavailable };
  const target = field(formData, "extras");
  return withWorkspace(async (ctx) =>
    manageState(await setExtraCount(extrasDeps(ctx, kind.data), kind.data, target)),
  );
}
