import { and, count, desc, eq, gte, max } from "drizzle-orm";
import type { Db } from "./outbox.ts";
import { form } from "./schema/form.ts";
import { submission } from "./schema/submission.ts";
import type { WorkspaceId } from "./tenant.ts";

// Read-only tenant repository for the dashboard's summaries (Home and the forms table).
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

/** Inbox responses since `since` (all of them when null). */
export async function countResponsesSince(
  workspaceId: WorkspaceId,
  db: Db,
  since: Date | null,
): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(submission)
    .where(
      since ? and(inInbox(workspaceId), gte(submission.createdAt, since)) : inInbox(workspaceId),
    );
  return row?.n ?? 0;
}

export type RecentResponse = {
  id: string;
  createdAt: Date;
  formId: string;
  formName: string;
  email: string | null;
};

/** The newest Inbox responses with their form's name, newest first. */
export async function latestResponses(
  workspaceId: WorkspaceId,
  db: Db,
  limit: number,
): Promise<RecentResponse[]> {
  return db
    .select({
      id: submission.id,
      createdAt: submission.createdAt,
      formId: submission.formId,
      formName: form.name,
      email: submission.email,
    })
    .from(submission)
    .innerJoin(
      form,
      and(eq(form.workspaceId, submission.workspaceId), eq(form.id, submission.formId)),
    )
    .where(inInbox(workspaceId))
    .orderBy(desc(submission.createdAt), desc(submission.id))
    .limit(limit);
}
