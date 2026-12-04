import { env } from "cloudflare:workers";
import { Client } from "pg";

// GET /ping: one pg client through Hyperdrive, then five sequential `SELECT 1`.
// Reports where the Worker ran and how long each step took. No data is read.
export default {
  async fetch(request: Request): Promise<Response> {
    if (new URL(request.url).pathname !== "/ping") return new Response("Not found", { status: 404 });
    const t0 = performance.now();
    const client = new Client({ connectionString: env.HYPERDRIVE.connectionString });
    await client.connect();
    const connectMs = performance.now() - t0;
    const queryMs: number[] = [];
    try {
      for (let i = 0; i < 5; i++) {
        const q = performance.now();
        await client.query("SELECT 1");
        queryMs.push(Math.round(performance.now() - q));
      }
    } finally {
      await client.end();
    }
    const cf = (request as Request & { cf?: { colo?: string } }).cf;
    return Response.json({
      region: env.REGION,
      placement: env.PLACEMENT,
      colo: cf?.colo ?? null,
      connectMs: Math.round(connectMs),
      queryMs,
      totalMs: Math.round(performance.now() - t0),
    });
  },
};
