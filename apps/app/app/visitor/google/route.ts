import { visitorGoogleDeps } from "@/lib/server.ts";
import { startVisitorGoogle } from "@/lib/visitor-google.ts";

// GET /visitor/google: a visitor's "Continue with Google" on a published page, on its way to
// Google (lib/visitor-google.ts).
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  return startVisitorGoogle(request, await visitorGoogleDeps());
}
