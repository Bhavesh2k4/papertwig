import { and, count, eq, max } from "drizzle-orm";
import type { Db } from "./outbox.ts";
import { submission } from "./schema/submission.ts";
import type { WorkspaceId } from "./tenant.ts";

// Read-only tenant repository for the forms table's summary (the Overview's is overview.ts).
// Only Inbox responses count here (`accepted`): spam and hidden (`over_quota`) responses
// are left out, as in the inbox. Every statement is scoped by the workspace id.

const inInbox = (workspaceId: WorkspaceId) =>
  and(eq(submission.workspaceId, workspaceId), eq(submission.status, "accepted"));

export type FormResponseStats = { responses: number; lastAt: Date | null };

/** Inbox responses and the newest one's time, per form id. Forms with none are absent. */
export async function formResponseStats(
  workspaceId: WorkspaceId,
  db: Db,
): Promise<Map<string, FormResponseStats>> {
  const rows = await db
    .select({
      formId: submission.formId,
      responses: count(),
      lastAt: max(submission.createdAt),
    })
    .from(submission)
    .where(inInbox(workspaceId))
    .groupBy(submission.formId);
  return new Map(rows.map((r) => [r.formId, { responses: r.responses, lastAt: r.lastAt }]));
}
