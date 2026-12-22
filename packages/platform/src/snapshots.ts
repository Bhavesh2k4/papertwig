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
  list(options: {
    prefix: string;
    cursor?: string;
  }): Promise<{ keys: { name: string }[]; list_complete: boolean; cursor?: string }>;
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

/**
 * Deleting a key that does not exist succeeds, so a repeated job is harmless. Each board's
 * ideas' comment copies go too (listed by prefix).
 */
export async function deleteBoards(kv: SnapshotStore, projectSlugs: string[]): Promise<void> {
  for (const slug of projectSlugs) {
    await kv.delete(boardKey(slug));
    await kv.delete(changelogKey(slug));
    let cursor: string | undefined;
    do {
      const page = await kv.list({
        prefix: `${commentsPrefix(slug)}`,
        ...(cursor ? { cursor } : {}),
      });
      for (const k of page.keys) await kv.delete(k.name);
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
  }
}

// One idea's comments (Phase 7 slice 4), apart from the board's copy so an idea's page
// reads only its own. Written by the jobs Worker when they change; the board's copy says how
// many there are, so an idea with none is never read.

const commentsPrefix = (projectSlug: string) => `comments/${projectSlug}/`;

export function ideaCommentsKey(projectSlug: string, ideaId: string): string {
  return `${commentsPrefix(projectSlug)}${ideaId}`;
}

/** The stored comments, or null when there is no copy. */
export async function readIdeaComments(
  kv: SnapshotStore,
  projectSlug: string,
  ideaId: string,
): Promise<unknown> {
  return (await kv.get(ideaCommentsKey(projectSlug, ideaId), "json")) ?? null;
}

/** Writes the idea's comments, or deletes its copy when `comments` is null. */
export async function writeIdeaComments(
  kv: SnapshotStore,
  projectSlug: string,
  ideaId: string,
  comments: unknown,
): Promise<void> {
  const key = ideaCommentsKey(projectSlug, ideaId);
  if (comments === null) await kv.delete(key);
  else await kv.put(key, JSON.stringify(comments));
}

/** A board's changelog (Phase 7 slice 6): its published posts, rendered. */
export function changelogKey(projectSlug: string): string {
  return `changelog/${projectSlug}`;
}

export async function readChangelog(kv: SnapshotStore, projectSlug: string): Promise<unknown> {
  return (await kv.get(changelogKey(projectSlug), "json")) ?? null;
}

export async function writeChangelog(
  kv: SnapshotStore,
  projectSlug: string,
  changelog: unknown,
): Promise<void> {
  await kv.put(changelogKey(projectSlug), JSON.stringify(changelog));
}

// A testimonial wall (Phase 8 slice 7), keyed by project and wall slug, so the pages
// Worker finds it from the host and path without a query. Rebuilt in place by the jobs
// Worker after each change that may alter what it shows.

const wallsPrefix = (projectSlug: string) => `wall/${projectSlug}/`;

export function wallKey(projectSlug: string, wallSlug: string): string {
  return `${wallsPrefix(projectSlug)}${wallSlug}`;
}

/** The stored wall, or null when there is no copy. */
export async function readWall(
  kv: SnapshotStore,
  projectSlug: string,
  wallSlug: string,
): Promise<unknown> {
  return (await kv.get(wallKey(projectSlug, wallSlug), "json")) ?? null;
}

export async function writeWall(
  kv: SnapshotStore,
  projectSlug: string,
  wallSlug: string,
  wall: unknown,
): Promise<void> {
  await kv.put(wallKey(projectSlug, wallSlug), JSON.stringify(wall));
}

/**
 * Deletes single walls' copies, and every wall of `projectSlugs` (listed by prefix).
 * Deleting a key that does not exist succeeds, so a repeated job is harmless.
 */
export async function deleteWalls(
  kv: SnapshotStore,
  walls: { projectSlug: string; wallSlug: string }[],
  projectSlugs: string[],
): Promise<void> {
  for (const w of walls) await kv.delete(wallKey(w.projectSlug, w.wallSlug));
  for (const slug of projectSlugs) {
    let cursor: string | undefined;
    do {
      const page = await kv.list({ prefix: wallsPrefix(slug), ...(cursor ? { cursor } : {}) });
      for (const k of page.keys) await kv.delete(k.name);
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
  }
}
