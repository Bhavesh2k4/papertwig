import { visitorGoogleDeps } from "@/lib/server.ts";
import { finishVisitorGoogle } from "@/lib/visitor-google.ts";

// GET /visitor/google/callback: Google's answer (lib/visitor-google.ts). An "Authorized redirect
// URI" of our Google client in every environment (docs/COMMANDS.md).
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  return finishVisitorGoogle(request, await visitorGoogleDeps());
}
