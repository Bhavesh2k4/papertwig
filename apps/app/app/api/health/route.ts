// Liveness check for deploy smoke tests and uptime monitors. It says only that the
// Worker answers: no version, environment or database state. A readiness check against
// the database is still to do (not in Phase 2 slice 1).
export const dynamic = "force-dynamic";

export function GET(): Response {
  return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
}
