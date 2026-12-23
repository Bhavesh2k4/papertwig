import {
  lockProviderSubscription,
  markPendingUpgrade,
  pendingUpgradeOf,
  recordBillingEvent,
  saveSubscription,
  userOfBillingCustomer,
} from "@papertwig/db/billing";
import type { Db, Tx } from "@papertwig/db/outbox";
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

/**
 * Runs a billing change's work with webhookStore in one transaction, then calls `changed`
 * once it is committed if a plan was saved: the caller tells the jobs Worker, which shows
 * what the old plan's limits held back (core outbox.ts ReleaseTask).
 */
export async function withWebhookStore<T>(
  db: Db,
  provider: string,
  key: CryptoKey,
  changed: () => Promise<void> | void,
  work: (store: WebhookStore) => Promise<T>,
): Promise<T> {
  let saved = false;
  const result = await db.transaction((tx) => {
    const store = webhookStore(tx, provider, key);
    return work({
      ...store,
      markPending: async (id, pending) => {
        await store.markPending(id, pending);
        saved = true;
      },
      save: async (userId, state, upgrade) => {
        const outcome = await store.save(userId, state, upgrade);
        if (outcome === "saved") saved = true;
        return outcome;
      },
    });
  });
  if (saved) await changed();
  return result;
}
