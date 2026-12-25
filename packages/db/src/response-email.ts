import type { FormDefinition } from "@papertwig/core";
import { and, eq, gte, lt, ne, sql } from "drizzle-orm";
import type { Db, Tx } from "./outbox.ts";
import { form, formVersion } from "./schema/form.ts";
import { project } from "./schema/project.ts";
import { submission } from "./schema/submission.ts";

// What the instant and thank-you email jobs read (Phase 6 slice 4b). Not a tenant
// repository: each job's workspace comes from its outbox row, never from the payload, and
// every query here is scoped by it (AGENTS.md). Answers are read to find the thank-you's
// address and
// for the ones the owner put in that email; they never go into a log.

export type ResponseForEmail = {
  formId: string;
  formName: string;
  projectName: string;
  kind: "form" | "waitlist";
  status: "accepted" | "over_quota" | "spam";
  answers: Record<string, unknown>;
  /** The definition the response was given on (its published version). */
  schema: FormDefinition;
};

/** The response with its form and version, or null when it is gone. */
export async function readResponseForEmail(
  tx: Db | Tx,
  workspaceId: string,
  response: { submissionId: string; createdAt: Date },
): Promise<ResponseForEmail | null> {
  const [row] = await tx
    .select({
      formId: submission.formId,
      formName: form.name,
      projectName: project.name,
      kind: form.kind,
      status: submission.status,
      answers: submission.answers,
      schema: formVersion.schema,
    })
    .from(submission)
    .innerJoin(
      form,
      and(eq(form.workspaceId, submission.workspaceId), eq(form.id, submission.formId)),
    )
    .innerJoin(
      project,
      and(eq(project.workspaceId, form.workspaceId), eq(project.id, form.projectId)),
    )
    .innerJoin(
      formVersion,
      and(
        eq(formVersion.workspaceId, submission.workspaceId),
        eq(formVersion.id, submission.versionId),
      ),
    )
    .where(
      and(
        eq(submission.workspaceId, workspaceId),
        eq(submission.id, response.submissionId),
        eq(submission.createdAt, response.createdAt),
      ),
    );
  if (!row) return null;
  const answers =
    typeof row.answers === "object" && row.answers !== null && !Array.isArray(row.answers)
      ? (row.answers as Record<string, unknown>)
      : {};
  return { ...row, answers, schema: row.schema as FormDefinition };
}

/** Accepted responses to the form from `since` up to (not including) `before`. */
export async function acceptedBetween(
  tx: Db | Tx,
  workspaceId: string,
  formId: string,
  since: Date,
  before: Date,
): Promise<number> {
  const [row] = await tx
    .select({ n: sql<string>`count(*)` })
    .from(submission)
    .where(
      and(
        eq(submission.workspaceId, workspaceId),
        eq(submission.formId, formId),
        eq(submission.status, "accepted"),
        gte(submission.createdAt, since),
        lt(submission.createdAt, before),
      ),
    );
  return Number(row?.n ?? 0);
}

/**
 * Whether another accepted response to the form gave the same address (case and spaces
 * ignored) to the question from `since` up to `before`: then it had its thank-you.
 */
export async function addressAnsweredBetween(
  tx: Db | Tx,
  workspaceId: string,
  query: {
    formId: string;
    questionId: string;
    address: string;
    exceptId: string;
    since: Date;
    before: Date;
  },
): Promise<boolean> {
  const [row] = await tx
    .select({ id: submission.id })
    .from(submission)
    .where(
      and(
        eq(submission.workspaceId, workspaceId),
        eq(submission.formId, query.formId),
        eq(submission.status, "accepted"),
        ne(submission.id, query.exceptId),
        gte(submission.createdAt, query.since),
        lt(submission.createdAt, query.before),
        sql`lower(trim(${submission.answers} ->> ${query.questionId})) = ${query.address.trim().toLowerCase()}`,
      ),
    )
    .limit(1);
  return row !== undefined;
}
