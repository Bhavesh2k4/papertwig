// Liveness check for deploy smoke tests and uptime monitors. It says only that the
// Worker answers: no version, environment or database state (no database binding yet).
export const dynamic = "force-dynamic";

export function GET(): Response {
  return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
}
