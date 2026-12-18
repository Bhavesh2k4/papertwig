// Copies of published form versions in Workers KV (Phase 3 slice 5; ARCHITECTURE.md,
// Publish). The only code that touches the SNAPSHOTS binding (AGENTS.md: bindings only
// through packages/platform).
//
// Keyed by version id. A version never changes, so a copy is never stale: which version is
// live comes from Postgres on every view, and a missing copy (not written yet, or KV not
// caught up, which can take 60 s or more) falls back to Postgres.

/** The parts of a KV namespace binding used here, so this file needs no Workers types. */
export type SnapshotStore = {
  get(key: string, type: "json"): Promise<unknown>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
};

export function snapshotKey(versionId: string): string {
  return `form-version/${versionId}`;
}

/** The stored definition, or null when there is no copy. */
export async function readSnapshot(kv: SnapshotStore, versionId: string): Promise<unknown> {
  return (await kv.get(snapshotKey(versionId), "json")) ?? null;
}

export async function writeSnapshot(
  kv: SnapshotStore,
  versionId: string,
  definition: unknown,
): Promise<void> {
  await kv.put(snapshotKey(versionId), JSON.stringify(definition));
}

/** Deleting a key that does not exist succeeds, so a repeated job is harmless. */
export async function deleteSnapshots(kv: SnapshotStore, versionIds: string[]): Promise<void> {
  for (const id of versionIds) await kv.delete(snapshotKey(id));
}

// A project's feedback board (Phase 7; ARCHITECTURE.md, Feedback board), keyed by project
// slug, since the pages Worker knows the slug from the host without a query. Rebuilt by the
// jobs Worker after each change, so unlike a form version it is replaced in place.

export function boardKey(projectSlug: string): string {
  return `board/${projectSlug}`;
}

/** The stored board, or null when there is no copy. */
export async function readBoard(kv: SnapshotStore, projectSlug: string): Promise<unknown> {
  return (await kv.get(boardKey(projectSlug), "json")) ?? null;
}

export async function writeBoard(
  kv: SnapshotStore,
  projectSlug: string,
  board: unknown,
): Promise<void> {
  await kv.put(boardKey(projectSlug), JSON.stringify(board));
}

/** Deleting a key that does not exist succeeds, so a repeated job is harmless. */
export async function deleteBoards(kv: SnapshotStore, projectSlugs: string[]): Promise<void> {
  for (const slug of projectSlugs) await kv.delete(boardKey(slug));
}
