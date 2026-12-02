import { env } from "cloudflare:workers";
import { z } from "zod";
import { spikeTokenMatches, withDb } from "@/db/client.ts";
import { insertOutbox, type OutboxMessage } from "@/db/outbox.ts";
import { importOutboxKey } from "@/lib/outbox-crypto.ts";
import { Slug, type Snapshot } from "@/lib/snapshot.ts";
import { SPIKE_HOST, SPIKE_WORKSPACE_ID } from "@/lib/spike.ts";

export const dynamic = "force-dynamic";

// Spike stand-in for "publish a form": writes an outbox row; the jobs Worker writes KV.
const PublishInput = z.object({ slug: Slug, title: z.string().trim().min(1).max(200) });

function fail(status: number, error: string): Response {
  return Response.json({ ok: false, error }, { status });
}

export async function POST(request: Request): Promise<Response> {
  const requestId = crypto.randomUUID();
  if (!(await spikeTokenMatches(request.headers.get("x-spike-token")))) return fail(401, "unauthorized");
  const parsed = PublishInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid body");

  // Workspace and host are fixed on the server, never taken from the request.
  const now = new Date();
  const snap: Snapshot = {
    v: 1,
    workspaceId: SPIKE_WORKSPACE_ID,
    host: SPIKE_HOST,
    slug: parsed.data.slug,
    title: parsed.data.title,
    version: now.getTime(),
    publishedAt: now.toISOString(),
  };
  let jobId: string;
  try {
    const key = await importOutboxKey(env.OUTBOX_KEY);
    jobId = (await withDb((db) => insertOutbox(SPIKE_WORKSPACE_ID, db, key, "spike.snapshot", snap))).id;
  } catch (err) {
    const e = err as { name?: unknown; code?: unknown };
    console.error(JSON.stringify({ op: "publish.insert", requestId, name: e?.name, code: e?.code }));
    return fail(500, "internal error");
  }
  try {
    await env.QUEUE.send({ id: jobId } satisfies OutboxMessage);
  } catch (err) {
    // The sweeper re-enqueues the row within a few minutes.
    console.error(JSON.stringify({ op: "outbox.enqueue", requestId, jobId, name: err instanceof Error ? err.name : "unknown" }));
  }
  return Response.json({ ok: true, jobId, version: snap.version }, { status: 202 });
}
