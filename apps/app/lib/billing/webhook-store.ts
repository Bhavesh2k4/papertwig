import {
  lockProviderSubscription,
  markPendingUpgrade,
  pendingUpgradeOf,
  recordBillingEvent,
  saveSubscription,
  userOfBillingCustomer,
} from "@papertwig/db/billing";
import type { Tx } from "@papertwig/db/outbox";
import type { WebhookStore } from "./webhook.ts";

/** A billing webhook's database work inside one transaction (db billing.ts). */
export function webhookStore(tx: Tx, provider: string): WebhookStore {
  return {
    record: (event) => recordBillingEvent(tx, { provider, ...event }),
    lock: (id) => lockProviderSubscription(tx, provider, id),
    userOf: (id) => userOfBillingCustomer(tx, provider, id),
    pendingUpgrade: (userId) => pendingUpgradeOf(tx, userId),
    markPending: (id, pending) => markPendingUpgrade(tx, provider, id, pending),
    save: (userId, state, upgrade) => saveSubscription(tx, userId, { provider, ...state }, upgrade),
  };
}
