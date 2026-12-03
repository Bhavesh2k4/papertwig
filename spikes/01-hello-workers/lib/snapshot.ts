import { z } from "zod";
import { PermanentError } from "../db/outbox.ts";

// Published snapshots in KV, keyed by host and slug. Written only by the jobs Worker from
// an outbox row; read by public pages. KV is eventually consistent (60 s or more between
// locations), so a reader can see a miss or an older version.

const Label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
export const Host = z
  .string()
  .max(253)
  .refine((h) => h.split(".").every((l) => Label.test(l)), "invalid host");
export const Slug = z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/);

export const Snapshot = z.object({
  v: z.literal(1),
  workspaceId: z.uuid(),
  host: Host,
  slug: Slug,
  title: z.string().trim().min(1).max(200),
  version: z.number().int().positive(),
  publishedAt: z.iso.datetime(),
});
export type Snapshot = z.infer<typeof Snapshot>;

export type SnapshotKv = Pick<KVNamespace, "get" | "put">;

// Returns null for anything that is not a valid host and slug, so raw input never
// becomes part of a key.
export function snapshotKey(host: unknown, slug: unknown): string | null {
  const h = Host.safeParse(host);
  const s = Slug.safeParse(slug);
  return h.success && s.success ? `snap:v1:${h.data}:${s.data}` : null;
}

function parseStored(text: string | null): Snapshot | null {
  if (text === null) return null;
  try {
    const parsed = Snapshot.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

// Outbox handler body. Idempotent: writing the same version again changes nothing, and an
// older version (out-of-order delivery) never replaces a newer one.
export async function writeSnapshot(kv: SnapshotKv, jobWorkspaceId: string | null, data: unknown): Promise<"written" | "unchanged"> {
  const parsed = Snapshot.safeParse(data);
  if (!parsed.success) throw new PermanentError("invalid_snapshot");
  const snap = parsed.data;
  if (snap.workspaceId !== jobWorkspaceId) throw new PermanentError("workspace_mismatch");
  const key = `snap:v1:${snap.host}:${snap.slug}`;
  const current = parseStored(await kv.get(key));
  if (current && current.version >= snap.version) return "unchanged";
  await kv.put(key, JSON.stringify(snap));
  return "written";
}

// Null on a miss, a bad key, or a stored value that no longer matches the schema.
export async function readSnapshot(kv: SnapshotKv, host: unknown, slug: unknown): Promise<Snapshot | null> {
  const key = snapshotKey(host, slug);
  if (!key) return null;
  const snap = parseStored(await kv.get(key));
  return snap && snap.host === host && snap.slug === slug ? snap : null;
}

// Public read for a resolved project: the key comes from the project's own subdomain, and a
// snapshot that names a different workspace is never served.
export async function readProjectSnapshot(
  kv: SnapshotKv,
  project: { slug: string; workspaceId: string },
  pagesDomain: string,
  slug: unknown,
): Promise<Snapshot | null> {
  const snap = await readSnapshot(kv, `${project.slug}.${pagesDomain}`, slug);
  return snap && snap.workspaceId === project.workspaceId ? snap : null;
}
