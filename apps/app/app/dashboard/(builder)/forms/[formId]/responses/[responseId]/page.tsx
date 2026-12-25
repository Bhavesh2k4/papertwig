import { FormId } from "@papertwig/core";
import { getSubmission } from "@papertwig/db/submission";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { withWorkspace } from "@/lib/server.ts";

export const dynamic = "force-dynamic";

const ResponseId = z.uuid();

// One response's own address, for links from elsewhere: opens it in the Responses tab, in
// whichever of Inbox and Spam it is now.
export default async function ResponsePage({
  params,
}: {
  params: Promise<{ formId: string; responseId: string }>;
}) {
  const raw = await params;
  const formId = FormId.safeParse(raw.formId);
  const id = ResponseId.safeParse(raw.responseId);
  if (!formId.success || !id.success) notFound();
  const r = await withWorkspace(({ db, workspace }) =>
    getSubmission(workspace.id, db, formId.data, id.data),
  );
  if (!r) notFound();
  const view = r.status === "spam" ? "view=spam&" : "";
  redirect(`/dashboard/forms/${r.form.id}/responses?${view}open=${r.id}`);
}
