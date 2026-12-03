import { env } from "cloudflare:workers";
import { z } from "zod";
import { spikeTokenMatches, withDb } from "@/db/client.ts";
import { insertOutbox, type OutboxMessage } from "@/db/outbox.ts";
import { resolveProjectBySlug } from "@/db/projects.ts";
import { pagesHost } from "@/lib/host.ts";
import { importOutboxKey } from "@/lib/outbox-crypto.ts";
import { Slug, type Snapshot } from "@/lib/snapshot.ts";

export const dynamic = "force-dynamic";

// Spike stand-in for "publish a form": writes an outbox row; the jobs Worker writes KV.
const PublishInput = z.object({ project: Slug, slug: Slug, title: z.string().trim().min(1).max(200) });

function fail(status: number, error: string): Response {
  return Response.json({ ok: false, error }, { status });
}

export async function POST(request: Request): Promise<Response> {
  const requestId = crypto.randomUUID();
  if (!(await spikeTokenMatches(request.headers.get("x-spike-token")))) return fail(401, "unauthorized");
  const parsed = PublishInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid body");

  // Workspace and host come from the project row, never from the request. (Spike: the
  // token stands in for a signed-in member; apps/ checks membership of that workspace.)
  const now = new Date();
  let jobId: string;
  let version: number;
  try {
    const key = await importOutboxKey(env.OUTBOX_KEY);
    const result = await withDb(async (db) => {
      const project = await resolveProjectBySlug(db, parsed.data.project);
      if (!project) return null;
      const snap: Snapshot = {
        v: 1,
        workspaceId: project.workspaceId,
        host: pagesHost(project.slug, env.PAGES_DOMAIN),
        slug: parsed.data.slug,
        title: parsed.data.title,
        version: now.getTime(),
        publishedAt: now.toISOString(),
      };
      const row = await insertOutbox(project.workspaceId, db, key, "spike.snapshot", snap);
      return { id: row.id, version: snap.version };
    });
    if (!result) return fail(404, "unknown project");
    jobId = result.id;
    version = result.version;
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
  return Response.json({ ok: true, jobId, version }, { status: 202 });
}
