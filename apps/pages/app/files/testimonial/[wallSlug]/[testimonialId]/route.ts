import { avatarKey, getFile } from "@papertwig/platform/files";
import { handleWallPhoto } from "@/lib/files.ts";
import { uploads } from "@/lib/server.ts";
import { loadWallAt } from "@/lib/wall-source.ts";

// GET /files/testimonial/<wall>/<testimonial id>: a testimonial's photo as that wall shows
// it (Phase 8 slice 7; the exit gate reads the wall's copy, not Postgres). Public, cached
// for WALL_PHOTO_MAX_AGE seconds. Checks and headers in lib/files.ts.
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ wallSlug: string; testimonialId: string }> },
): Promise<Response> {
  const { wallSlug, testimonialId } = await params;
  return handleWallPhoto(request, wallSlug, testimonialId, {
    wall: async (host, slug) => (await loadWallAt(host, slug))?.snapshot ?? null,
    get: (ws, project, id) => getFile(uploads(), avatarKey(ws, project, id)),
  });
}
