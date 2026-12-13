import type { Db } from "@papertwig/db/outbox";
import { findLiveForm, readLiveDefinition } from "@papertwig/db/public-form";
import { readSnapshot } from "@papertwig/platform/snapshots";
import { type Loaded, loadLiveForm } from "./live-form.ts";
import { pagesSite, snapshots } from "./server.ts";

/** The published form at this host and slug, from Postgres and KV (lib/live-form.ts). */
export function loadPublishedForm(
  db: Db,
  host: string | null,
  formSlug: string,
): Promise<Loaded | null> {
  return loadLiveForm(pagesSite(), host, formSlug, {
    findLive: (project, slug) => findLiveForm(db, project, slug),
    readFromKv: (versionId) => readSnapshot(snapshots(), versionId),
    readFromDb: (live) => readLiveDefinition(db, live),
  });
}
