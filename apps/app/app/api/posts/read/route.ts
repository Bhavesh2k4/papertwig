import { appOrigin, withWorkspace } from "@/lib/server.ts";
import { handleReadPost } from "@/lib/testimonial-read-post.ts";

// POST /api/posts/read: what a Bluesky post says, to look at before adding it as a
// testimonial (lib/testimonial-read-post.ts). It authorises itself: only a signed-in member
// of a workspace may ask, and nothing of the workspace is read or changed.
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return withWorkspace(() =>
    handleReadPost(request, {
      origin: appOrigin(),
      now: () => new Date(),
      fetch: (url, init) => fetch(url, init),
    }),
  );
}
