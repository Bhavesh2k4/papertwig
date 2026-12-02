import { env } from "cloudflare:workers";
import { headers } from "next/headers";
import { withDb } from "@/db/client.ts";
import { insertOutbox, type OutboxMessage } from "@/db/outbox.ts";
import type { Db } from "@/db/pings.ts";
import { type Auth, createAuth } from "./auth.ts";
import { importOutboxKey } from "./outbox-crypto.ts";

// Spike only: in apps/ the bindings belong in packages/platform.
export function withAuth<T>(fn: (auth: Auth) => Promise<T>): Promise<T> {
  return withDb((db) =>
    fn(
      createAuth(db, {
        baseURL: env.BETTER_AUTH_URL,
        secret: env.BETTER_AUTH_SECRET,
        sendMagicLink: (data) => enqueueMagicLink(db, data),
      }),
    ),
  );
}

// The email itself is sent by the jobs Worker (spikes/02-jobs). If the queue send fails,
// the row stays and the sweeper re-enqueues it within a few minutes.
async function enqueueMagicLink(db: Db, data: { email: string; url: string }): Promise<void> {
  const key = await importOutboxKey(env.OUTBOX_KEY);
  const { id } = await insertOutbox(null, db, key, "auth.magic_link", data);
  try {
    await env.QUEUE.send({ id } satisfies OutboxMessage);
  } catch (err) {
    console.error(JSON.stringify({ op: "outbox.enqueue", requestId: crypto.randomUUID(), jobId: id, name: err instanceof Error ? err.name : "unknown" }));
  }
}

export async function getSession() {
  const h = await headers();
  return withAuth((auth) => auth.api.getSession({ headers: h }));
}
