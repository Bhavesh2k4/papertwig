import { env, waitUntil } from "cloudflare:workers";
import {
  importSealKey,
  type OutboxMessage,
  POSITIONS_NUDGE,
  POSITIONS_NUDGE_DELAY_S,
} from "@papertwig/core";
import { badgeHref, parseAppOrigin } from "@papertwig/core/badge";
import { importFileLinkKey } from "@papertwig/core/file-link";
import type { EventDataPoint } from "@papertwig/core/form-events";
import { parsePagesUrl } from "@papertwig/core/pages-url";
import { PURCHASES_CHECK } from "@papertwig/core/purchase";
import { importSelfVisitKey } from "@papertwig/core/self-visit";
import {
  DEFAULT_VOTE_REBUILD_SECONDS,
  importVoterKey,
  parseRebuildSeconds,
} from "@papertwig/core/vote";
import type { Db } from "@papertwig/db/outbox";
import { readCustomHost } from "@papertwig/platform/custom-hostnames";
import { withDb } from "@papertwig/platform/db";
import type { FileStore } from "@papertwig/platform/files";
import { log } from "@papertwig/platform/log";
import type { SnapshotStore } from "@papertwig/platform/snapshots";
import type { HostSite } from "./host.ts";

// The pages Worker's only reader of Cloudflare bindings. Everything else asks here. It
// holds no session and five secrets: FILE_LINK_KEY, which only checks the app's file
// links, TURNSTILE_SECRET_KEY, which only checks visitors' Turnstile tokens, OUTBOX_KEY,
// which only seals the confirmation jobs (waitlist and votes) and the notes of a visitor's
// "Continue with Google" (core google-email.ts), SELF_VISIT_KEY, which only
// checks the app's "open the live page" links and the cookie that keeps the owner's own
// visits out of analytics, and VOTER_KEY, which only signs the cookie that remembers a
// board's confirmed voter. The app's cookies never reach these hosts.

/**
 * Where published pages live: PAGES_URL, and the custom domains listed in KV (lib/host.ts).
 * Throws (a 500, logged) when PAGES_URL is missing.
 */
export function pagesSite(): HostSite {
  const site = parsePagesUrl(env.PAGES_URL ?? "");
  if (!site) {
    log.error("pages.env", { error: "Missing or invalid environment variables: PAGES_URL" });
    throw new Error("PAGES_URL is missing or invalid");
  }
  return { ...site, customHost: (hostname) => readCustomHost(env.SNAPSHOTS, hostname) };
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

/** True while this key (a visitor's address) is under the analytics events rate limit. */
export async function allowEvents(key: string): Promise<boolean> {
  const { success } = await env.EVENT_LIMIT.limit({ key });
  return success;
}

/** Writes form analytics data points. Never throws: analytics must never break a page. */
export function writeEvents(points: readonly EventDataPoint[]): void {
  try {
    for (const point of points) env.FORM_EVENTS.writeDataPoint(point);
  } catch (err) {
    log.warn("events.write", { error: err instanceof Error ? err.name : "unknown" });
  }
}

/**
 * The key for the owner's own-visit links and cookie, or null when SELF_VISIT_KEY is
 * missing or invalid (logged): then every visit is counted and the link just opens the form.
 */
export async function selfVisitKey(): Promise<CryptoKey | null> {
  try {
    return await importSelfVisitKey(env.SELF_VISIT_KEY ?? "");
  } catch {
    log.warn("pages.env", { error: "Missing or invalid environment variables: SELF_VISIT_KEY" });
    return null;
  }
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

/** Seals outbox payloads (waitlist and vote confirmation emails). Throws (a 500, logged) when missing. */
export function outboxKey(): Promise<CryptoKey> {
  return importSealKey(env.OUTBOX_KEY ?? "").catch((err: unknown) => {
    log.error("pages.env", { error: "Missing or invalid environment variables: OUTBOX_KEY" });
    throw err;
  });
}

/**
 * Wakes the jobs Worker for a stored outbox row. The row is already committed and the
 * jobs Worker's next check run picks it up (within the hour), so a failure is logged, not
 * shown.
 */
export async function enqueue(jobId: string): Promise<void> {
  try {
    await env.QUEUE.send({ id: jobId } satisfies OutboxMessage);
  } catch (err) {
    log.warn("outbox.enqueue", { jobId, error: err instanceof Error ? err.name : "unknown" });
  }
}

/**
 * Sends a board's rebuild after VOTE_REBUILD_SECONDS, so the votes of the next minutes are
 * one KV write. The row is committed and the next check run finds it anyway, so a failure
 * is logged, not shown.
 */
export async function enqueueRebuild(jobIds: string[]): Promise<void> {
  if (jobIds.length === 0) return;
  const delaySeconds = voteRebuildSeconds();
  try {
    await env.QUEUE.sendBatch(
      jobIds.map((id) => ({ body: { id } satisfies OutboxMessage, delaySeconds })),
    );
  } catch (err) {
    log.warn("outbox.enqueue", { error: err instanceof Error ? err.name : "unknown" });
  }
}

/** VOTE_REBUILD_SECONDS; the default, logged, when it is missing or out of range. */
function voteRebuildSeconds(): number {
  const seconds = parseRebuildSeconds(env.VOTE_REBUILD_SECONDS);
  if (seconds !== null) return seconds;
  log.warn("pages.env", {
    error: "Missing or invalid environment variables: VOTE_REBUILD_SECONDS",
  });
  return DEFAULT_VOTE_REBUILD_SECONDS;
}

/** Signs the cookie that remembers a board's voter. Throws (a 500, logged) when missing. */
export function voterKey(): Promise<CryptoKey> {
  return importVoterKey(env.VOTER_KEY ?? "").catch((err: unknown) => {
    log.error("pages.env", { error: "Missing or invalid environment variables: VOTER_KEY" });
    throw err;
  });
}

/**
 * Tells the jobs Worker, a minute from now, that a waitlist's positions changed (a confirm
 * or a leave). Its next check run finds the change anyway, so a failure is logged.
 */
export async function nudgePositions(): Promise<void> {
  try {
    await env.QUEUE.send(POSITIONS_NUDGE, { delaySeconds: POSITIONS_NUDGE_DELAY_S });
  } catch (err) {
    log.warn("positions.nudge", { error: err instanceof Error ? err.name : "unknown" });
  }
}

/**
 * Has the jobs Worker ask about new testimonials' payments. Its hourly run finds them anyway,
 * so a failure is logged.
 */
export async function nudgePurchases(): Promise<void> {
  try {
    await env.QUEUE.send(PURCHASES_CHECK);
  } catch (err) {
    log.warn("purchases.nudge", { error: err instanceof Error ? err.name : "unknown" });
  }
}

export function withPagesDb<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  return withDb(env.HYPERDRIVE, waitUntil, fn);
}
