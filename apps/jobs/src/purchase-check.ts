import {
  type PaymentFetch,
  type PaymentProvider,
  type PaymentReader,
  PURCHASES_CHECK,
  type Purchase,
} from "@papertwig/core/purchase";
import { stripeReader } from "@papertwig/core/stripe-purchase";
import type { PurchaseToCheck } from "@papertwig/db/purchase-check";
import { log } from "@papertwig/platform/log";
import type { Later } from "./handlers.ts";

// "Verified purchase" (Phase 10; db purchase-check.ts): asks each project's payment provider
// whether a testimonial's email has paid, soon after it is sent and then daily while it has, so
// a refund takes the mark away. No answer changes nothing. The database, fetch and the keys are
// passed in, so it is tested without them. Emails, keys and payments are never logged.

const READERS: Record<PaymentProvider, (fetch: PaymentFetch) => PaymentReader> = {
  stripe: stripeReader,
};
/** In one run: each asks up to ten times, and Workers Free allows 50. A full run starts another. */
export const PURCHASES_RUN = 4;

export type PurchaseCheckDeps = {
  due: (limit: number) => Promise<PurchaseToCheck[]>;
  /** The owner's key, opened. */
  open: (due: PurchaseToCheck) => Promise<string>;
  fetch: PaymentFetch;
  save: (
    due: PurchaseToCheck,
    found: string | null,
  ) => Promise<{ purchase: Purchase | null; jobIds: string[] }>;
  failed: (connectionId: string, problem: "refused" | "unavailable") => Promise<string[]>;
  /** Marks whose key was refused for too long. */
  dropRefused: () => Promise<{ projects: number; jobIds: string[] }>;
  later: Later;
};

export async function checkPurchases(deps: PurchaseCheckDeps): Promise<void> {
  const queue = (jobIds: string[]) => {
    for (const id of jobIds) deps.later({ id }, 0);
  };
  const dropped = await deps.dropRefused();
  queue(dropped.jobIds);
  const due = await deps.due(PURCHASES_RUN);
  const total = { checked: 0, paid: 0, refunded: 0, none: 0, failed: 0 };
  /** Not asked again in this run. */
  const down = new Set<string>();
  for (const one of due) {
    if (down.has(one.connectionId)) continue;
    const answer = await look(deps, one);
    if (!answer.ok) {
      down.add(one.connectionId);
      total.failed += 1;
      queue(await deps.failed(one.connectionId, answer.problem));
      continue;
    }
    const { purchase, jobIds } = await deps.save(one, answer.value);
    total.checked += 1;
    if (purchase) total[purchase] += 1;
    queue(jobIds);
  }
  if (due.length > 0 || dropped.projects > 0)
    log.info("purchases.check", { ...total, dropped: dropped.projects });
  // One left alone isn't due again until later, so this ends.
  if (due.length === PURCHASES_RUN) deps.later(PURCHASES_CHECK, 0);
}

/** The payment found before if it stands, else another by the same email. */
async function look(deps: PurchaseCheckDeps, one: PurchaseToCheck) {
  const reader = READERS[one.provider](deps.fetch);
  const key = await deps.open(one);
  if (one.purchaseId) {
    const stands = await reader.stands(key, one.purchaseId);
    if (!stands.ok) return stands;
    if (stands.value) return { ok: true, value: one.purchaseId } as const;
  }
  return reader.find(key, one.email);
}
