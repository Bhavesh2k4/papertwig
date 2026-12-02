import { spikeTokenMatches, withDb } from "@/db/client.ts";
import { getPing, insertPing } from "@/db/pings.ts";
import { PingCreate, PingQuery } from "./input.ts";

export const dynamic = "force-dynamic";

// Fixed on the server; never taken from the request.
const SPIKE_WORKSPACE_ID = "019ade00-0000-7000-8000-000000000001";

function fail(status: number, error: string): Response {
  return Response.json({ ok: false, error }, { status });
}

function logError(op: string, err: unknown): void {
  // Name and code only: pg error details can contain row values.
  const e = err as { name?: unknown; code?: unknown };
  console.error(JSON.stringify({ op, requestId: crypto.randomUUID(), name: e?.name, code: e?.code }));
}

export async function POST(request: Request): Promise<Response> {
  if (!(await spikeTokenMatches(request.headers.get("x-spike-token")))) return fail(401, "unauthorized");
  const parsed = PingCreate.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid body");
  try {
    const row = await withDb((db) => insertPing(SPIKE_WORKSPACE_ID, db, parsed.data.body));
    return Response.json({ ok: true, id: row.id }, { status: 201 });
  } catch (err) {
    logError("ping.insert", err);
    return fail(500, "internal error");
  }
}

export async function GET(request: Request): Promise<Response> {
  const parsed = PingQuery.safeParse({ id: new URL(request.url).searchParams.get("id") });
  if (!parsed.success) return fail(400, "invalid id");
  try {
    const row = await withDb((db) => getPing(SPIKE_WORKSPACE_ID, db, parsed.data.id));
    if (!row) return fail(404, "not found");
    return Response.json({ ok: true, id: row.id, body: row.body, createdAt: row.createdAt });
  } catch (err) {
    logError("ping.get", err);
    return fail(500, "internal error");
  }
}
