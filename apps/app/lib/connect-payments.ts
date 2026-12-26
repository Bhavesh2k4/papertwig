import { canManageWorkspace } from "@papertwig/core";
import { PAYMENT_READERS } from "@papertwig/core/payment-readers";
import { hasFeature, type PlanKey } from "@papertwig/core/plans";
import {
  ConnectPayments,
  keyCheckMessage,
  PAYMENT_ERRORS,
  type PaymentFetch,
  type PaymentProvider,
} from "@papertwig/core/purchase";

// The key behind "Verified purchase" (Phase 10; core purchase.ts), taken from the workspace's
// owner on a paid plan. It is tried against the provider before it is kept, so a key that can't
// do the job is refused while its page is still open. The key is never logged or sent back.

export type ConnectPaymentsDeps = {
  workspace: { role: string; plan: PlanKey };
  /** Test-mode keys, whose payments aren't real: only while developing. */
  allowTest: boolean;
  fetch: PaymentFetch;
  /** False when the project is gone. */
  save: (
    projectId: string,
    connection: { provider: PaymentProvider; key: string },
  ) => Promise<boolean>;
};

/** What stands in the way, or null once the key is kept. */
export async function connectPaymentKey(
  input: unknown,
  { workspace, allowTest, fetch, save }: ConnectPaymentsDeps,
): Promise<string | null> {
  if (!canManageWorkspace(workspace.role)) return PAYMENT_ERRORS.owner;
  if (!hasFeature(workspace.plan, "verifiedPurchase")) return PAYMENT_ERRORS.plan;
  const parsed = ConnectPayments.safeParse(input);
  if (!parsed.success) return PAYMENT_ERRORS.invalid;
  const { projectId, provider, key } = parsed.data;
  const reader = PAYMENT_READERS[provider](fetch);
  const problem = reader.keyProblem(key, { allowTest });
  if (problem) return problem;
  const checked = await reader.checkKey(key);
  if (!checked.ok) return keyCheckMessage(provider, checked);
  return (await save(projectId, { provider, key })) ? null : PAYMENT_ERRORS.notFound;
}
