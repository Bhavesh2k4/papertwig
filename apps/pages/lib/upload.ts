import type { FormDefinition } from "@papertwig/core";
import { isLocked } from "@papertwig/core/entitlements";
import { type PagesSite, projectFromHost } from "@papertwig/core/pages-url";
import { PLANS, type PlanKey } from "@papertwig/core/plans";
import {
  answerUploadRule,
  storeUpload,
  UPLOAD_ERRORS,
  UploadQuery,
  uploadReply,
} from "@papertwig/core/upload";
import type { InsertUploadResult, NewUpload } from "@papertwig/db/public-upload";

// A visitor's file for a live form (Phase 3 slice 6; ARCHITECTURE.md, Upload). Its own
// file, with storage, database and rate limiter passed in, so it is tested without Workers.
//
// Cheapest refusal first: same-origin request, host, query, rate limit, live form and
// question. Then core's storeUpload reads the body with a cap, decides the type from its
// bytes, stores it in R2 and records the row within the workspace's storage (removing the
// file again if the row cannot be recorded).

export type LiveTarget = {
  workspaceId: string;
  formId: string;
  definition: FormDefinition;
  /** Projects of the workspace made before this form's (core isLocked). */
  olderProjects: number;
};

export type UploadDeps = {
  site: PagesSite;
  /** False when this visitor has uploaded too much in the last minute. */
  allow: (key: string) => Promise<boolean>;
  findLive: (projectSlug: string, formSlug: string) => Promise<LiveTarget | null>;
  plan: (workspaceId: string) => Promise<PlanKey>;
  newId: () => string;
  put: (target: LiveTarget, id: string, bytes: Uint8Array, contentType: string) => Promise<void>;
  remove: (target: LiveTarget, id: string) => Promise<void>;
  insert: (
    workspaceId: string,
    row: NewUpload,
    storageBytes: number,
  ) => Promise<InsertUploadResult>;
};

const refuse = (status: number, message: string) => uploadReply(status, { ok: false, message });

export async function handleUpload(request: Request, deps: UploadDeps): Promise<Response> {
  const host = request.headers.get("host");
  const projectSlug = host ? projectFromHost(deps.site, host) : null;
  if (!host || !projectSlug) return refuse(404, UPLOAD_ERRORS.notTaking);
  // Only the form's own page may upload: another site cannot fill a workspace's storage
  // through a visitor's browser. (The x-file-name header also forces a CORS preflight,
  // which this route never answers.)
  if (request.headers.get("origin") !== `${deps.site.protocol}//${host}`) {
    return refuse(403, UPLOAD_ERRORS.notTaking);
  }
  const url = new URL(request.url);
  const query = UploadQuery.safeParse({
    form: url.searchParams.get("form"),
    question: url.searchParams.get("question"),
  });
  if (!query.success) return refuse(400, UPLOAD_ERRORS.badRequest);

  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  if (!(await deps.allow(`upload:${ip}`))) return refuse(429, UPLOAD_ERRORS.tooMany);

  const target = await deps.findLive(projectSlug, query.data.form);
  if (!target) return refuse(404, UPLOAD_ERRORS.notTaking);
  const plan = await deps.plan(target.workspaceId);
  // A project beyond the plan after a downgrade takes no responses, so no files either.
  if (isLocked(target.olderProjects, PLANS[plan].limits.projects)) {
    return refuse(403, UPLOAD_ERRORS.notTaking);
  }
  const rule = answerUploadRule(target.definition, query.data.question, plan);
  if (!rule) return refuse(400, UPLOAD_ERRORS.notTaking);

  return storeUpload(request, rule, {
    newId: deps.newId,
    put: (id, bytes, type) => deps.put(target, id, bytes, type),
    remove: (id) => deps.remove(target, id),
    record: (row) =>
      deps.insert(
        target.workspaceId,
        { ...row, formId: target.formId, purpose: "answer", questionId: query.data.question },
        PLANS[plan].limits.storageBytes,
      ),
  });
}
