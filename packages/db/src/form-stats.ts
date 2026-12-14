import type { FormDefinition } from "@papertwig/core";
import { readQuestionCounts, type StatsDay } from "@papertwig/core/form-events";
import { and, asc, eq, gte, inArray } from "drizzle-orm";
import type { Db, Tx } from "./outbox.ts";
import { form, formVersion } from "./schema/form.ts";
import { statsDaily } from "./schema/stats.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for a form's daily analytics (Phase 5 slice 7). The jobs Worker writes
// the rows (stats-rollup.ts); the Analytics tab reads them here.

export type FormStatsDay = StatsDay & { day: string };

/** The form's days from `fromDay` (YYYY-MM-DD, UTC) on, oldest first. */
export async function readFormStats(
  workspaceId: WorkspaceId,
  db: Db,
  formId: string,
  fromDay: string,
): Promise<FormStatsDay[]> {
  const rows = await db
    .select({
      day: statsDaily.day,
      views: statsDaily.views,
      starts: statsDaily.starts,
      completions: statsDaily.completions,
      questions: statsDaily.questions,
    })
    .from(statsDaily)
    .where(
      and(
        eq(statsDaily.workspaceId, workspaceId),
        eq(statsDaily.resourceType, "form"),
        eq(statsDaily.resourceId, formId),
        gte(statsDaily.day, fromDay),
      ),
    )
    .orderBy(asc(statsDaily.day));
  return rows.map((r) => ({ ...r, questions: readQuestionCounts(r.questions) }));
}

/**
 * The live version's questions, in order, for the report's labels; null when the form is
 * not published (or not this workspace's).
 */
export async function readLiveQuestions(
  workspaceId: WorkspaceId,
  db: Db,
  formId: string,
): Promise<FormDefinition["questions"] | null> {
  const [row] = await db
    .select({ schema: formVersion.schema })
    .from(form)
    .innerJoin(
      formVersion,
      and(
        eq(formVersion.workspaceId, form.workspaceId),
        eq(formVersion.id, form.publishedVersionId),
      ),
    )
    .where(and(eq(form.workspaceId, workspaceId), eq(form.id, formId)));
  // Every version was checked in full when it was published (core publishProblems).
  return row ? (row.schema as FormDefinition).questions : null;
}

/** Deletes these forms' analytics, in the transaction that deletes the forms. */
export async function deleteFormStats(
  workspaceId: WorkspaceId,
  tx: Tx,
  formIds: string[],
): Promise<void> {
  if (formIds.length === 0) return;
  await tx
    .delete(statsDaily)
    .where(
      and(
        eq(statsDaily.workspaceId, workspaceId),
        eq(statsDaily.resourceType, "form"),
        inArray(statsDaily.resourceId, formIds),
      ),
    );
}
