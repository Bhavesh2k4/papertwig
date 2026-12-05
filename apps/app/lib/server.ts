import { env, waitUntil } from "cloudflare:workers";
import { importSealKey, type OutboxMessage } from "@papertwig/core";
import { type Db, insertOutbox } from "@papertwig/db/outbox";
import { parseEnv } from "@papertwig/platform";
import { withDb } from "@papertwig/platform/db";
import { log } from "@papertwig/platform/log";
import { headers } from "next/headers";
import { z } from "zod";
import { type Auth, createAuth } from "./auth.ts";

// The app's only reader of Cloudflare bindings and secrets. Everything else asks here.

const Secrets = z.object({
  BETTER_AUTH_URL: z.url({ protocol: /^https?$/ }),
  BETTER_AUTH_SECRET: z.string().min(32),
  GOOGLE_CLIENT_ID: z.string(),
  GOOGLE_CLIENT_SECRET: z.string(),
  OUTBOX_KEY: z.string(),
});
type Secrets = z.infer<typeof Secrets>;

export function secrets(): Secrets {
  const result = parseEnv(Secrets, {
    BETTER_AUTH_URL: env.BETTER_AUTH_URL,
    BETTER_AUTH_SECRET: env.BETTER_AUTH_SECRET,
    GOOGLE_CLIENT_ID: env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: env.GOOGLE_CLIENT_SECRET,
    OUTBOX_KEY: env.OUTBOX_KEY,
  });
  if (!result.ok) {
    log.error("app.env", { error: result.error });
    throw new Error(result.error);
  }
  return result.env;
}

// The email is sent by the jobs Worker. If the queue send fails, the row stays and the
// sweeper re-enqueues it within about three minutes.
async function enqueueMagicLink(db: Db, outboxKey: string, data: { email: string; url: string }) {
  const key = await importSealKey(outboxKey);
  const { id } = await insertOutbox(null, db, key, "auth.magic_link", data);
  try {
    await env.QUEUE.send({ id } satisfies OutboxMessage);
  } catch (err) {
    log.warn("outbox.enqueue", { jobId: id, error: err instanceof Error ? err.name : "unknown" });
  }
}

export function withAuth<T>(fn: (auth: Auth, baseURL: string) => Promise<T>): Promise<T> {
  const s = secrets();
  return withDb(env.HYPERDRIVE, waitUntil, (db) =>
    fn(
      createAuth(db, {
        baseURL: s.BETTER_AUTH_URL,
        secret: s.BETTER_AUTH_SECRET,
        google: { clientId: s.GOOGLE_CLIENT_ID, clientSecret: s.GOOGLE_CLIENT_SECRET },
        sendMagicLink: (data) => enqueueMagicLink(db, s.OUTBOX_KEY, data),
      }),
      s.BETTER_AUTH_URL,
    ),
  );
}

// The signed-in user, or null. Reads the session from the database on every call.
export async function getSession() {
  const h = await headers();
  return withAuth((auth) => auth.api.getSession({ headers: h }));
}
