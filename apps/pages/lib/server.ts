import { env, waitUntil } from "cloudflare:workers";
import { importSealKey, type OutboxMessage } from "@papertwig/core";
import { badgeHref, parseAppOrigin } from "@papertwig/core/badge";
import { importFileLinkKey } from "@papertwig/core/file-link";
import { type PagesSite, parsePagesUrl } from "@papertwig/core/pages-url";
import type { Db } from "@papertwig/db/outbox";
import { withDb } from "@papertwig/platform/db";
import type { FileStore } from "@papertwig/platform/files";
import { log } from "@papertwig/platform/log";
import type { SnapshotStore } from "@papertwig/platform/snapshots";

// The pages Worker's only reader of Cloudflare bindings. Everything else asks here. It
// holds no session and three secrets: FILE_LINK_KEY, which only checks the app's file
// links, TURNSTILE_SECRET_KEY, which only checks visitors' Turnstile tokens, and
// OUTBOX_KEY, which only seals the waitlist's confirmation jobs. The app's cookies never
// reach these hosts.

/** Where published pages live: PAGES_URL. Throws (a 500, logged) when it is missing. */
export function pagesSite(): PagesSite {
  const site = parsePagesUrl(env.PAGES_URL ?? "");
  if (!site) {
    log.error("pages.env", { error: "Missing or invalid environment variables: PAGES_URL" });
    throw new Error("PAGES_URL is missing or invalid");
  }
  return site;
}

/** The badge's link to the app (APP_URL). Throws (a 500, logged) when it is missing. */
export function badgeLink(): string {
  const origin = parseAppOrigin(env.APP_URL ?? "");
  if (!origin) {
    log.error("pages.env", { error: "Missing or invalid environment variables: APP_URL" });
    throw new Error("APP_URL is missing or invalid");
  }
  return badgeHref(origin);
}

/**
 * The app's origin (APP_URL), which may read pictures for the QR code's logo, or null when
 * it is missing: pictures still serve, only that read is refused.
 */
export function appOrigin(): string | null {
  return parseAppOrigin(env.APP_URL ?? "");
}

export function snapshots(): SnapshotStore {
  return env.SNAPSHOTS;
}

export function uploads(): FileStore {
  return env.UPLOADS;
}

/** True while this key (a visitor's address) is under the upload rate limit. */
export async function allowUpload(key: string): Promise<boolean> {
  const { success } = await env.UPLOAD_LIMIT.limit({ key });
  return success;
}

/** True while this key (a visitor's address) is under the submit rate limit. */
export async function allowSubmit(key: string): Promise<boolean> {
  const { success } = await env.SUBMIT_LIMIT.limit({ key });
  return success;
}

/** Turnstile's public site key for the form's page. Throws (a 500, logged) when missing. */
export function turnstileSiteKey(): string {
  return required("TURNSTILE_SITE_KEY", env.TURNSTILE_SITE_KEY);
}

/** Turnstile's secret, for checking tokens. Throws (a 500, logged) when missing. */
export function turnstileSecret(): string {
  return required("TURNSTILE_SECRET_KEY", env.TURNSTILE_SECRET_KEY);
}

function required(name: string, value: string | undefined): string {
  if (value) return value;
  log.error("pages.env", { error: `Missing or invalid environment variables: ${name}` });
  throw new Error(`${name} is missing`);
}

/** The key that checks the app's short-lived file links. Throws (a 500, logged) when missing. */
export function fileLinkKey(): Promise<CryptoKey> {
  const value = env.FILE_LINK_KEY ?? "";
  return importFileLinkKey(value).catch((err: unknown) => {
    log.error("pages.env", { error: "Missing or invalid environment variables: FILE_LINK_KEY" });
    throw err;
  });
}

/** Seals outbox payloads (waitlist confirmation emails). Throws (a 500, logged) when missing. */
export function outboxKey(): Promise<CryptoKey> {
  return importSealKey(env.OUTBOX_KEY ?? "").catch((err: unknown) => {
    log.error("pages.env", { error: "Missing or invalid environment variables: OUTBOX_KEY" });
    throw err;
  });
}

/**
 * Wakes the jobs Worker for a stored outbox row. The row is already committed and the
 * sweeper picks it up within about three minutes, so a failure is logged, not shown.
 */
export async function enqueue(jobId: string): Promise<void> {
  try {
    await env.QUEUE.send({ id: jobId } satisfies OutboxMessage);
  } catch (err) {
    log.warn("outbox.enqueue", { jobId, error: err instanceof Error ? err.name : "unknown" });
  }
}

export function withPagesDb<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  return withDb(env.HYPERDRIVE, waitUntil, fn);
}
