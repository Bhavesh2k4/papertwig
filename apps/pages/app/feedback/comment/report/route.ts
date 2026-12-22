import { reportComment } from "@papertwig/db/public-comment";
import { handleReport } from "@/lib/comment-report.ts";
import { allowSubmit, pagesSite, withPagesDb } from "@/lib/server.ts";

// POST /feedback/comment/report: a visitor reports a comment to the board's owner (Phase 7
// slice 4b). Checks and order in lib/comment-report.ts.
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  return handleReport(request, {
    site: pagesSite(),
    allow: allowSubmit,
    report: (projectSlug, commentId) =>
      withPagesDb((db) => reportComment(db, projectSlug, commentId)),
  });
}
