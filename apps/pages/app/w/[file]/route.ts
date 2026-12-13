import { code, file } from "virtual:papertwig-widget";
import { bundleResponse } from "@/lib/loader.ts";

// GET /w/<hash>.js: the embed loader itself (Phase 5 slice 1). Details in lib/loader.ts.
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ file: string }> },
): Promise<Response> {
  return bundleResponse((await params).file, { file, code });
}
