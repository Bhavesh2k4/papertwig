// Uploaded files in R2 (Phase 3 slice 6; ARCHITECTURE.md, Upload). The only code that
// touches the UPLOADS binding (AGENTS.md: bindings only through packages/platform). Through
// the binding no R2 access keys exist anywhere.
//
// Keys are `w/<workspace>/f/<form>/<upload>`: no visitor-chosen text, and everything of a
// form sits under one prefix, so deleting a form (or project, or workspace) deletes its
// files by listing that prefix. A testimonial's avatar (Phase 8 slice 1) is
// `w/<workspace>/t/<project>/<testimonial>`, under its project's prefix the same way.

/** The parts of an R2 bucket binding used here, so this file needs no Workers types. */
export type FileStore = {
  put(
    key: string,
    value: Uint8Array,
    options: { httpMetadata: { contentType: string } },
  ): Promise<unknown>;
  get(key: string): Promise<{ body: ReadableStream; size: number } | null>;
  delete(keys: string | string[]): Promise<void>;
  list(options: {
    prefix: string;
    cursor?: string;
    limit?: number;
  }): Promise<{ objects: { key: string }[]; truncated: boolean; cursor?: string }>;
};

export function fileKey(workspaceId: string, formId: string, uploadId: string): string {
  return `${formFilesPrefix(workspaceId, formId)}${uploadId}`;
}

export function formFilesPrefix(workspaceId: string, formId: string): string {
  return `w/${workspaceId}/f/${formId}/`;
}

export function avatarKey(workspaceId: string, projectId: string, testimonialId: string): string {
  return `${projectAvatarsPrefix(workspaceId, projectId)}${testimonialId}`;
}

export function projectAvatarsPrefix(workspaceId: string, projectId: string): string {
  return `w/${workspaceId}/t/${projectId}/`;
}

export async function putFile(
  store: FileStore,
  key: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<void> {
  await store.put(key, bytes, { httpMetadata: { contentType } });
}

/** The stored file, or null when there is none. */
export async function getFile(
  store: FileStore,
  key: string,
): Promise<{ body: ReadableStream; size: number } | null> {
  return store.get(key);
}

/** Deleting a key that does not exist succeeds, so a repeated job is harmless. */
export async function deleteFiles(store: FileStore, keys: string[]): Promise<void> {
  for (let i = 0; i < keys.length; i += LIST_LIMIT) {
    await store.delete(keys.slice(i, i + LIST_LIMIT));
  }
}

// R2 lists at most 1,000 keys a page and deletes at most 1,000 in one call.
const LIST_LIMIT = 1000;

/** Deletes every file under the prefix, page by page. Returns how many it deleted. */
export async function deleteFilesUnder(store: FileStore, prefix: string): Promise<number> {
  if (!/^w\/[^/]+\/[ft]\/[^/]+\/$/.test(prefix)) throw new Error("Refusing an unexpected prefix");
  let deleted = 0;
  // Each page is deleted before the next is listed, so listing again from the start
  // (no cursor) always sees what is left.
  for (;;) {
    const page = await store.list({ prefix, limit: LIST_LIMIT });
    const keys = page.objects.map((o) => o.key);
    if (keys.length > 0) await store.delete(keys);
    deleted += keys.length;
    if (!page.truncated || keys.length === 0) return deleted;
  }
}
