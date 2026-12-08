import { FormId, PLANS } from "@papertwig/core";
import { pictureUploadRule, storeUpload, UPLOAD_ERRORS, uploadReply } from "@papertwig/core/upload";
import { newUploadId } from "@papertwig/db/public-upload";
import { addPicture } from "@papertwig/db/upload";
import { deleteFiles, fileKey, putFile } from "@papertwig/platform/files";
import { appOrigin, uploads, withWorkspace } from "@/lib/server.ts";

// POST /api/forms/<form id>/images: the owner uploads a picture-choice image from the
// builder (Phase 3 slice 6). A route rather than a Server Action because actions are
// capped at 1 MB and pictures may be 2 MB. It authorises itself: the workspace comes from
// this request's session, and a form of another workspace is not found. Only the app's
// own pages may call it (the session cookie is SameSite=Lax as well).
export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ formId: string }> },
): Promise<Response> {
  if (request.headers.get("origin") !== appOrigin()) {
    return uploadReply(403, { ok: false, message: UPLOAD_ERRORS.notTaking });
  }
  const formId = FormId.safeParse((await params).formId);
  if (!formId.success) return uploadReply(404, { ok: false, message: UPLOAD_ERRORS.notTaking });
  return withWorkspace(({ db, workspace }) => {
    const key = (id: string) => fileKey(workspace.id, formId.data, id);
    return storeUpload(request, pictureUploadRule(workspace.plan), {
      newId: newUploadId,
      put: (id, bytes, type) => putFile(uploads(), key(id), bytes, type),
      remove: (id) => deleteFiles(uploads(), [key(id)]),
      record: (row) =>
        addPicture(
          workspace.id,
          db,
          { ...row, formId: formId.data },
          PLANS[workspace.plan].limits.storageBytes,
        ),
    });
  });
}
