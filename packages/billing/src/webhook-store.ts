import {
  lockProviderSubscription,
  markPendingUpgrade,
  pendingUpgradeOf,
  recordBillingEvent,
  saveSubscription,
  userOfBillingCustomer,
} from "@papertwig/db/billing";
import type { Tx } from "@papertwig/db/outbox";
import { queueAccountBoards } from "@papertwig/db/public-board";
import { queueAccountWalls } from "@papertwig/db/wall-build";
import type { WebhookStore } from "./webhook.ts";

/**
 * A billing webhook's database work inside one transaction (db billing.ts). A plan saved
 * can lock or unlock projects and change the badge, so the account's feedback boards and
 * testimonial walls (Phase 8 slice 7) are rebuilt (their jobs are picked up by the outbox sweep, at the next check run).
 */
export function webhookStore(tx: Tx, provider: string, key: CryptoKey): WebhookStore {
  return {
    record: (event) => recordBillingEvent(tx, { provider, ...event }),
    lock: (id) => lockProviderSubscription(tx, provider, id),
    userOf: (id) => userOfBillingCustomer(tx, provider, id),
    pendingUpgrade: (userId) => pendingUpgradeOf(tx, userId),
    markPending: (id, pending) => markPendingUpgrade(tx, provider, id, pending),
    save: async (userId, state, upgrade) => {
      const result = await saveSubscription(tx, userId, { provider, ...state }, upgrade);
      if (result === "saved") {
        await queueAccountBoards(tx, key, { userId });
        await queueAccountWalls(tx, key, { userId });
      }
      return result;
    },
  };
}
