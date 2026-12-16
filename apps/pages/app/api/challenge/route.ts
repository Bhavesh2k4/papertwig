import { challengeHtml, challengeParent } from "@/lib/challenge.ts";
import { pagesSite, turnstileSiteKey } from "@/lib/server.ts";

// GET /api/challenge?parent=<custom domain>: Turnstile in a frame for a form on a custom
// domain (lib/challenge.ts). Under /api, which no form slug can take. proxy.ts sets who may
// frame it, from the same check.
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const site = pagesSite();
  const parent = await challengeParent(
    site,
    request.headers.get("host"),
    new URL(request.url).searchParams.get("parent"),
  );
  if (!parent) {
    return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  }
  return new Response(challengeHtml(turnstileSiteKey(), `https://${parent}`), {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}
