import { env, waitUntil } from "cloudflare:workers";
import { type BillingConfig, parseBillingConfig } from "@papertwig/billing/config";
import { createDodoProvider, dodoApi } from "@papertwig/billing/dodo";
import type { WebhookDeps } from "@papertwig/billing/webhook";
import { withWebhookStore } from "@papertwig/billing/webhook-store";
import {
  importFileLinkKey,
  importSealKey,
  type OutboxMessage,
  type PagesSite,
  POSITIONS_NUDGE,
  POSITIONS_NUDGE_DELAY_S,
  parsePagesUrl,
  parseSignupEmails,
  RELEASE_NOW,
} from "@papertwig/core";
import type { BillingProvider } from "@papertwig/core/billing";
import type { ExtraKind } from "@papertwig/core/plans";
import { PURCHASES_CHECK } from "@papertwig/core/purchase";
import { importSelfVisitKey } from "@papertwig/core/self-visit";
import { INVITES_CHECK } from "@papertwig/core/testimonial-invite";
import { WEBHOOK_SECRET_PATTERN } from "@papertwig/core/webhook-verify";
import { type Db, insertOutbox } from "@papertwig/db/outbox";
import { ensureWorkspace, type Workspace } from "@papertwig/db/workspace";
import { parseEnv } from "@papertwig/platform";
import { streamFromDb, withDb } from "@papertwig/platform/db";
import type { FileStore } from "@papertwig/platform/files";
import { log } from "@papertwig/platform/log";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { type Auth, createAuth } from "./auth.ts";
import type { VisitorGoogleDeps } from "./visitor-google.ts";

// The app's only reader of Cloudflare bindings and secrets. Everything else asks here.

const Secrets = z.object({
  BETTER_AUTH_URL: z.url({ protocol: /^https?$/ }),
  BETTER_AUTH_SECRET: z.string().min(32),
  GOOGLE_CLIENT_ID: z.string(),
  GOOGLE_CLIENT_SECRET: z.string(),
  OUTBOX_KEY: z.string(),
  PAGES_URL: z.string().refine((v) => parsePagesUrl(v) !== null),
  FILE_LINK_KEY: z.string(),
  // The MCP server's origin (Phase 8b): AI apps' tokens are for its /mcp endpoint.
  MCP_URL: z.url({ protocol: /^https?$/ }),
  // Production only (cloudflare.config.ts): who may create an account; unset is anyone.
  SIGNUP_EMAILS: z.string().optional(),
});
type Secrets = z.infer<typeof Secrets>;

export function secrets(): Secrets {
  const result = parseEnv(Secrets, {
    BETTER_AUTH_URL: env.BETTER_AUTH_URL,
    BETTER_AUTH_SECRET: env.BETTER_AUTH_SECRET,
    GOOGLE_CLIENT_ID: env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: env.GOOGLE_CLIENT_SECRET,
    OUTBOX_KEY: env.OUTBOX_KEY,
    PAGES_URL: env.PAGES_URL,
    FILE_LINK_KEY: env.FILE_LINK_KEY,
    MCP_URL: env.MCP_URL,
    SIGNUP_EMAILS: "SIGNUP_EMAILS" in env ? env.SIGNUP_EMAILS : undefined,
  });
  if (!result.ok) {
    log.error("app.env", { error: result.error });
    throw new Error(result.error);
  }
  return result.env;
}

/** Where published pages live (PAGES_URL, checked by secrets()). */
export function pagesSite(): PagesSite {
  const site = parsePagesUrl(secrets().PAGES_URL);
  if (!site) throw new Error("PAGES_URL is invalid");
  return site;
}

export function outboxKey(): Promise<CryptoKey> {
  return importSealKey(secrets().OUTBOX_KEY);
}

/**
 * Seals webhook signing secrets (Phase 5 slice 4). Read on its own, not in secrets(), so a
 * missing key breaks only the webhook actions, never sign-in or the rest of the dashboard.
 */
export function webhookKey(): Promise<CryptoKey> {
  const result = parseEnv(z.object({ WEBHOOK_ENCRYPTION_KEY: z.string() }), {
    WEBHOOK_ENCRYPTION_KEY: env.WEBHOOK_ENCRYPTION_KEY,
  });
  if (!result.ok) {
    log.error("app.env", { error: result.error });
    throw new Error(result.error);
  }
  return importSealKey(result.env.WEBHOOK_ENCRYPTION_KEY, "WEBHOOK_ENCRYPTION_KEY");
}

/**
 * Signs the owner's "open the live page" links (core self-visit.ts). Read on its own, not
 * in secrets(), so a missing key only makes those links open the form without the cookie.
 * Null when missing or invalid (logged).
 */
export async function selfVisitKey(): Promise<CryptoKey | null> {
  try {
    return await importSelfVisitKey(env.SELF_VISIT_KEY ?? "");
  } catch {
    log.error("app.env", { error: "Missing or invalid environment variables: SELF_VISIT_KEY" });
    return null;
  }
}

/**
 * The payment provider, or null while billing is off. Read on its own, not in secrets(), so
 * missing or wrong billing settings only turn billing off (logged), never the dashboard.
 */
function billingConfig(): BillingConfig | null {
  const result = parseBillingConfig({
    DODO_PAYMENTS_API_KEY: env.DODO_PAYMENTS_API_KEY,
    DODO_PAYMENTS_ENVIRONMENT: env.DODO_PAYMENTS_ENVIRONMENT,
    DODO_PRODUCT_STARTER_MONTHLY: env.DODO_PRODUCT_STARTER_MONTHLY,
    DODO_PRODUCT_STARTER_YEARLY: env.DODO_PRODUCT_STARTER_YEARLY,
    DODO_PRODUCT_PRO_MONTHLY: env.DODO_PRODUCT_PRO_MONTHLY,
    DODO_PRODUCT_PRO_YEARLY: env.DODO_PRODUCT_PRO_YEARLY,
    DODO_ADDON_DOMAIN_MONTHLY: env.DODO_ADDON_DOMAIN_MONTHLY,
    DODO_ADDON_DOMAIN_YEARLY: env.DODO_ADDON_DOMAIN_YEARLY,
    DODO_ADDON_SEAT_MONTHLY: env.DODO_ADDON_SEAT_MONTHLY,
    DODO_ADDON_SEAT_YEARLY: env.DODO_ADDON_SEAT_YEARLY,
  });
  if (result.status === "invalid") log.error("app.env", { error: result.error });
  return result.status === "on" ? result.config : null;
}

export function billing(): BillingProvider | null {
  const config = billingConfig();
  return config ? createDodoProvider(config, dodoApi(config), billingWebhookKey()) : null;
}

/**
 * An extra is on sale: billing is on and both its add-ons are set (custom domains, Phase 6
 * slice 6; seats, Phase 6b slice 4).
 */
export function sellsExtras(kind: ExtraKind): boolean {
  return billingConfig()?.addons[kind] != null;
}

/** Dodo's webhook signing secret, or null while unset (or wrong, which is logged). */
function billingWebhookKey(): string | null {
  const key = env.DODO_PAYMENTS_WEBHOOK_KEY;
  if (!key) return null;
  if (WEBHOOK_SECRET_PATTERN.test(key)) return key;
  log.error("app.env", { error: "DODO_PAYMENTS_WEBHOOK_KEY" });
  return null;
}

/**
 * What a billing webhook needs (billing webhook.ts). No provider without the webhook key
 * (answered 503). The database is opened only once a delivery has passed its signature check.
 */
export function billingWebhookDeps(): WebhookDeps {
  const provider = billingWebhookKey() ? billing() : null;
  if (!provider) {
    // The webhook answers 503 without opening the database.
    return {
      provider: null,
      transaction: async () => {
        throw new Error("billing is off");
      },
    };
  }
  return {
    provider,
    transaction: (work) =>
      withDb(env.HYPERDRIVE, waitUntil, async (db) =>
        withWebhookStore(db, provider.name, await outboxKey(), planSaved, work),
      ),
  };
}

/** Signs short-lived links to visitors' files (core file-link.ts). */
export function fileLinkKey(): Promise<CryptoKey> {
  return importFileLinkKey(secrets().FILE_LINK_KEY);
}

/** Where the owner's picture-choice images are stored (R2, through the binding). */
export function uploads(): FileStore {
  return env.UPLOADS;
}

/** Where customers point their custom domain's CNAME (this environment's zone; slice 6). */
export function customDomainTarget(): string {
  return env.CUSTOM_DOMAIN_TARGET;
}

/** The app's own origin, for checking that a request came from its pages. */
export function appOrigin(): string {
  return new URL(secrets().BETTER_AUTH_URL).origin;
}

/** What a visitor's "Continue with Google" needs (visitor-google.ts). */
export async function visitorGoogleDeps(): Promise<VisitorGoogleDeps> {
  const s = secrets();
  return {
    key: await outboxKey(),
    origin: appOrigin(),
    clientId: s.GOOGLE_CLIENT_ID,
    clientSecret: s.GOOGLE_CLIENT_SECRET,
    // Workers' fetch can't be called as another object's method.
    fetch: (input, init) => fetch(input, init),
    now: () => new Date(),
    onError: (reason) => log.warn("visitor.google", { error: reason }),
  };
}

/**
 * Hands an outbox row to the queue. If the send fails, the row stays and the jobs
 * Worker's next check run enqueues it (within the hour), so a failure here is logged and
 * not shown to the person.
 */
export async function enqueue(jobId: string | null): Promise<void> {
  if (!jobId) return;
  try {
    await env.QUEUE.send({ id: jobId } satisfies OutboxMessage);
  } catch (err) {
    log.warn("outbox.enqueue", { jobId, error: err instanceof Error ? err.name : "unknown" });
  }
}

/**
 * Tells the jobs Worker, a minute from now, that a waitlist's positions changed (an entry
 * removed). Its next check run finds the change anyway, so a failure is logged.
 */
export async function nudgePositions(): Promise<void> {
  try {
    await env.QUEUE.send(POSITIONS_NUDGE, { delaySeconds: POSITIONS_NUDGE_DELAY_S });
  } catch (err) {
    log.warn("positions.nudge", { error: err instanceof Error ? err.name : "unknown" });
  }
}

/**
 * Has the jobs Worker ask a newly connected payment provider about the emails already given.
 * Its hourly run asks anyway, so a failure is logged.
 */
export async function nudgePurchases(): Promise<void> {
  try {
    await env.QUEUE.send(PURCHASES_CHECK);
  } catch (err) {
    log.warn("purchases.nudge", { error: err instanceof Error ? err.name : "unknown" });
  }
}

/** Has the jobs Worker send testimonial invites that are due now, not at its next hourly run. */
export async function nudgeInvites(): Promise<void> {
  try {
    await env.QUEUE.send(INVITES_CHECK);
  } catch (err) {
    log.warn("invites.nudge", { error: err instanceof Error ? err.name : "unknown" });
  }
}

/**
 * Tells the jobs Worker that a plan was saved, so what the old one's limits held back shows
 * right away (Phase 9 slice 5). Its next check run looks anyway, so a failure is logged.
 */
export async function planSaved(): Promise<void> {
  try {
    await env.QUEUE.send(RELEASE_NOW);
  } catch (err) {
    log.warn("limits.release", { error: err instanceof Error ? err.name : "unknown" });
  }
}

/**
 * A response body read from the database a piece at a time, on a connection of its own
 * that stays open while the body is read (the CSV exports, Phase 5 slice 3).
 */
export function streamWithDb(
  next: (db: Db) => Promise<string | null>,
  onError: (err: unknown) => void,
): ReadableStream<Uint8Array> {
  return streamFromDb(env.HYPERDRIVE, waitUntil, next, onError);
}

// The email is sent by the jobs Worker.
async function enqueueMagicLink(db: Db, outboxKey: string, data: { email: string; url: string }) {
  const key = await importSealKey(outboxKey);
  const { id } = await insertOutbox(null, db, key, "auth.magic_link", data);
  await enqueue(id);
}

function withAuthDb<T>(fn: (auth: Auth, baseURL: string, db: Db) => Promise<T>): Promise<T> {
  const s = secrets();
  return withDb(env.HYPERDRIVE, waitUntil, (db) =>
    fn(
      createAuth(db, {
        baseURL: s.BETTER_AUTH_URL,
        secret: s.BETTER_AUTH_SECRET,
        mcpUrl: s.MCP_URL,
        google: { clientId: s.GOOGLE_CLIENT_ID, clientSecret: s.GOOGLE_CLIENT_SECRET },
        signupEmails: parseSignupEmails(s.SIGNUP_EMAILS),
        sendMagicLink: (data) => enqueueMagicLink(db, s.OUTBOX_KEY, data),
      }),
      s.BETTER_AUTH_URL,
      db,
    ),
  );
}

export function withAuth<T>(fn: (auth: Auth, baseURL: string) => Promise<T>): Promise<T> {
  return withAuthDb((auth, baseURL) => fn(auth, baseURL));
}

// The signed-in user, or null. Reads the session from the database on every call.
export async function getSession() {
  const h = await headers();
  return withAuth((auth) => auth.api.getSession({ headers: h }));
}

export type SessionData = NonNullable<Awaited<ReturnType<Auth["api"]["getSession"]>>>;

// For pages and routes with no workspace yet (the invite link, Phase 6b slice 3b): the
// database, Better Auth, and the signed-in user or null. Never creates a workspace.
export async function withSessionDb<T>(
  fn: (ctx: { db: Db; auth: Auth; baseURL: string; session: SessionData | null }) => Promise<T>,
): Promise<T> {
  const h = await headers();
  return withAuthDb(async (auth, baseURL, db) =>
    fn({ db, auth, baseURL, session: await auth.api.getSession({ headers: h }) }),
  );
}

export type SessionUser = { id: string; name: string; email: string; image: string | null };

export type WorkspaceContext = {
  db: Db;
  userId: string;
  user: SessionUser;
  /** The workspace this login has open (Phase 6b slice 2). */
  workspace: Workspace;
  /** This login's session row, to open another workspace in it. */
  sessionId: string;
  /** Better Auth for this request, with the request's headers, for its own user API. */
  auth: Auth;
  headers: Headers;
};

// For dashboard pages and Server Actions: reads the session from this request's cookies,
// sends a signed-out visitor to /sign-in, and finds (or on first use creates) the workspace
// this login has open. Call it inside each action, never with values from an enclosing component.
// Tenant queries take `workspace.id` from here, never from request input.
export async function withWorkspace<T>(fn: (ctx: WorkspaceContext) => Promise<T>): Promise<T> {
  const h = await headers();
  return withAuthDb(async (auth, _baseURL, db) => {
    const session = await auth.api.getSession({ headers: h });
    if (!session) redirect("/sign-in");
    const sessionId = session.session.id;
    const workspace = await ensureWorkspace(db, session.user.id, sessionId);
    const { id, name, email, image } = session.user;
    const user = { id, name, email, image: image ?? null };
    return fn({ db, userId: id, user, workspace, sessionId, auth, headers: h });
  });
}
