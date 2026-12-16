import { canManageWorkspace, type PlanKey } from "@papertwig/core";
import {
  BILLING_ERRORS,
  type BillingProvider,
  CheckoutChoice,
  checkoutRefusal,
  type SubscriptionPlan,
} from "@papertwig/core/billing";
import type { BillingCustomer } from "@papertwig/db/billing";

// What the Plan page's Upgrade and Manage billing buttons do (settings/plan/actions.ts),
// apart from the framework, so the checks can be tested. The person pays, not the workspace
// (owner, 2026-12-16), and the workspace's plan is its owner's, so only the owner buys from
// its Plan page. The workspace, its plan and the person come from the session; the form
// sends only a plan and an interval.

export const PLAN_PATH = "/dashboard/settings/plan";

export type BillingDeps = {
  provider: BillingProvider | null;
  workspace: { role: string; plan: PlanKey };
  user: { id: string; email: string; name: string };
  appOrigin: string;
  subscription: () => Promise<SubscriptionPlan | null>;
  getCustomer: () => Promise<BillingCustomer | null>;
  saveCustomer: (customer: BillingCustomer) => Promise<BillingCustomer>;
};

export type BillingResult = { ok: true; url: string } | { ok: false; message: string };

const fail = (message: string): BillingResult => ({ ok: false, message });

async function customerFor(
  deps: BillingDeps,
  provider: BillingProvider,
): Promise<BillingCustomer | null> {
  const found = await deps.getCustomer();
  if (found) return found;
  const made = await provider.createCustomer({
    userId: deps.user.id,
    email: deps.user.email,
    name: deps.user.name,
  });
  if (!made.ok) return null;
  return deps.saveCustomer({ provider: provider.name, providerCustomerId: made.customerId });
}

export async function startCheckout(deps: BillingDeps, input: unknown): Promise<BillingResult> {
  const choice = CheckoutChoice.safeParse(input);
  if (!choice.success) return fail(BILLING_ERRORS.not_upgrade);
  const subscription = await deps.subscription();
  const refusal = checkoutRefusal({
    canManage: canManageWorkspace(deps.workspace.role),
    billingOn: deps.provider !== null,
    plan: deps.workspace.plan,
    subscriptionStatus: subscription?.status ?? null,
    target: choice.data.plan,
  });
  if (refusal) return fail(BILLING_ERRORS[refusal]);
  const provider = deps.provider;
  if (!provider) return fail(BILLING_ERRORS.off);

  const customer = await customerFor(deps, provider);
  if (!customer) return fail(BILLING_ERRORS.unavailable);
  const link = await provider.createCheckout({
    userId: deps.user.id,
    customerId: customer.providerCustomerId,
    plan: choice.data.plan,
    interval: choice.data.interval,
    returnUrl: `${deps.appOrigin}${PLAN_PATH}?checkout=done`,
    cancelUrl: `${deps.appOrigin}${PLAN_PATH}`,
  });
  return link.ok ? link : fail(BILLING_ERRORS.unavailable);
}

export async function openPortal(deps: BillingDeps): Promise<BillingResult> {
  if (!canManageWorkspace(deps.workspace.role)) return fail(BILLING_ERRORS.not_allowed);
  if (!deps.provider) return fail(BILLING_ERRORS.off);
  const customer = await deps.getCustomer();
  if (!customer) return fail(BILLING_ERRORS.noCustomer);
  const link = await deps.provider.createPortal({
    customerId: customer.providerCustomerId,
    returnUrl: `${deps.appOrigin}${PLAN_PATH}`,
  });
  return link.ok ? link : fail(BILLING_ERRORS.unavailable);
}
