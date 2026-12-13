import { file } from "virtual:papertwig-widget";
import { stubResponse } from "@/lib/loader.ts";

// GET /w.js: the embed loader's stable address (Phase 5 slice 1). Details in lib/loader.ts.
export const dynamic = "force-dynamic";

export function GET(): Response {
  return stubResponse(file);
}
