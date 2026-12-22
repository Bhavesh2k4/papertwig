import {
  CommentReportBody,
  type CommentReportResponse,
  REPORT_ERRORS,
} from "@papertwig/core/comment";
import { readCommentBody } from "./comment.ts";
import { type HostSite, projectOfHost } from "./host.ts";

// A visitor's report of a comment (Phase 7 slice 4b): POST /feedback/comment/report on the
// project's pages host or custom domain. It adds one to the comment's report count, which
// only the owner sees, and changes nothing public, so it needs no email or Turnstile: host,
// same origin, rate limit (the submit limit, keyed apart), body. A comment that doesn't
// show there (hidden, deleted, another project's) answers the same, so nothing is learnt.

export type ReportDeps = {
  site: HostSite;
  /** False when this visitor has sent too many in the last minute. */
  allow: (key: string) => Promise<boolean>;
  report: (projectSlug: string, commentId: string) => Promise<boolean>;
};

const reply = (status: number, body: CommentReportResponse) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

export async function handleReport(request: Request, deps: ReportDeps): Promise<Response> {
  const host = request.headers.get("host");
  const projectSlug = host ? await projectOfHost(deps.site, host) : null;
  if (!host || !projectSlug) return reply(404, { ok: false, message: REPORT_ERRORS.failed });
  if (request.headers.get("origin") !== `${deps.site.protocol}//${host}`) {
    return reply(403, { ok: false, message: REPORT_ERRORS.failed });
  }
  const ip = request.headers.get("cf-connecting-ip");
  if (!(await deps.allow(`report:${ip ?? "local"}`))) {
    return reply(429, { ok: false, message: REPORT_ERRORS.tooMany });
  }
  const input = CommentReportBody.safeParse(await readCommentBody(request));
  if (!input.success) return reply(400, { ok: false, message: REPORT_ERRORS.failed });
  await deps.report(projectSlug, input.data.commentId);
  return reply(200, { ok: true });
}
