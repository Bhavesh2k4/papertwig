import { NextResponse, type NextRequest } from "next/server";
import { classifyHost, routeAllowed } from "@/lib/host.ts";
import { hostConfig } from "@/lib/spike.ts";

// Host gate (slice 6): pages hosts serve only /p/*, so sign-in, the dashboard and the APIs
// never run (or set cookies) there; unknown hosts get nothing. See lib/host.ts.
export function proxy(request: NextRequest): Response {
  const site = classifyHost(request.headers.get("host"), hostConfig());
  if (!routeAllowed(site, request.nextUrl.pathname)) return new Response("Not found", { status: 404 });
  return NextResponse.next();
}
