export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({
    ok: true,
    runtime: typeof navigator === "undefined" ? "unknown" : navigator.userAgent,
    time: new Date().toISOString(),
  });
}
