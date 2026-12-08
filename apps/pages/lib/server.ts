import { env, waitUntil } from "cloudflare:workers";
import { importFileLinkKey } from "@papertwig/core/file-link";
import { type PagesSite, parsePagesUrl } from "@papertwig/core/pages-url";
import type { Db } from "@papertwig/db/outbox";
import { withDb } from "@papertwig/platform/db";
import type { FileStore } from "@papertwig/platform/files";
import { log } from "@papertwig/platform/log";
import type { SnapshotStore } from "@papertwig/platform/snapshots";

// The pages Worker's only reader of Cloudflare bindings. Everything else asks here. It
// holds no session and one secret, FILE_LINK_KEY, which only checks the app's file links.
// The app's cookies never reach these hosts.

/** Where published pages live: PAGES_URL. Throws (a 500, logged) when it is missing. */
export function pagesSite(): PagesSite {
  const site = parsePagesUrl(env.PAGES_URL ?? "");
  if (!site) {
    log.error("pages.env", { error: "Missing or invalid environment variables: PAGES_URL" });
    throw new Error("PAGES_URL is missing or invalid");
  }
  return site;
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

/** The key that checks the app's short-lived file links. Throws (a 500, logged) when missing. */
export function fileLinkKey(): Promise<CryptoKey> {
  const value = env.FILE_LINK_KEY ?? "";
  return importFileLinkKey(value).catch((err: unknown) => {
    log.error("pages.env", { error: "Missing or invalid environment variables: FILE_LINK_KEY" });
    throw err;
  });
}

export function withPagesDb<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  return withDb(env.HYPERDRIVE, waitUntil, fn);
}
