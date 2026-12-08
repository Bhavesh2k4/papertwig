import { env, waitUntil } from "cloudflare:workers";
import { type PagesSite, parsePagesUrl } from "@papertwig/core/pages-url";
import type { Db } from "@papertwig/db/outbox";
import { withDb } from "@papertwig/platform/db";
import { log } from "@papertwig/platform/log";
import type { SnapshotStore } from "@papertwig/platform/snapshots";

// The pages Worker's only reader of Cloudflare bindings. Everything else asks here. It
// holds no secrets: no session, no keys. The app's cookies never reach these hosts.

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

export function withPagesDb<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  return withDb(env.HYPERDRIVE, waitUntil, fn);
}
