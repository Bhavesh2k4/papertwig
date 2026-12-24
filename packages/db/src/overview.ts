import type { DayCount, FormDay, FormVisitsDay } from "@papertwig/core/overview";
import { and, count, desc, eq, gt, gte, inArray, ne, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Db } from "./outbox.ts";
import { board, idea, voter } from "./schema/feedback.ts";
import { form } from "./schema/form.ts";
import { statsDaily } from "./schema/stats.ts";
import { submission } from "./schema/submission.ts";
import { testimonial } from "./schema/testimonial.ts";
import type { WorkspaceId } from "./tenant.ts";

// Read-only tenant repository for a project's Overview and card (Phase 10): what came in per
// UTC day and what is newest, from every tool. Core overview.ts adds it up. Only what the owner can
// see counts: Inbox responses (activity.ts), and testimonials not hidden past the plan's.

/** The UTC day of a time, YYYY-MM-DD. */
const dayOf = (column: PgColumn) =>
  sql<string>`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD')`;

/** Midnight UTC at the start of `day` (YYYY-MM-DD). */
const startOf = (day: string) => new Date(`${day}T00:00:00Z`);

const formsOf = (db: Db, workspaceId: WorkspaceId, projectId: string) =>
  db
    .select({ id: form.id })
    .from(form)
    .where(and(eq(form.workspaceId, workspaceId), eq(form.projectId, projectId)));

/** Inbox responses per form and day, from `fromDay` on. */
export async function projectResponseDays(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  fromDay: string,
): Promise<FormDay[]> {
  const day = dayOf(submission.createdAt);
  return db
    .select({ formId: submission.formId, day, n: count() })
    .from(submission)
    .where(
      and(
        eq(submission.workspaceId, workspaceId),
        eq(submission.status, "accepted"),
        inArray(submission.formId, formsOf(db, workspaceId, projectId)),
        gte(submission.createdAt, startOf(fromDay)),
      ),
    )
    .groupBy(submission.formId, day);
}

const visitsOf = (db: Db, workspaceId: WorkspaceId, projectId: string) =>
  and(
    eq(statsDaily.workspaceId, workspaceId),
    eq(statsDaily.resourceType, "form"),
    inArray(statsDaily.resourceId, formsOf(db, workspaceId, projectId)),
  );

/** Visits, starts and completions per form and day, from `fromDay` on. */
export async function projectVisitDays(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  fromDay: string,
): Promise<FormVisitsDay[]> {
  return db
    .select({
      formId: statsDaily.resourceId,
      day: statsDaily.day,
      views: statsDaily.views,
      starts: statsDaily.starts,
      completions: statsDaily.completions,
    })
    .from(statsDaily)
    .where(and(visitsOf(db, workspaceId, projectId), gte(statsDaily.day, fromDay)));
}

/** Whether any of the project's forms was ever visited. */
export async function projectVisited(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
): Promise<boolean> {
  const rows = await db
    .select({ day: statsDaily.day })
    .from(statsDaily)
    .where(and(visitsOf(db, workspaceId, projectId), gt(statsDaily.views, 0)))
    .limit(1);
  return rows.length > 0;
}

const ideasOf = (workspaceId: WorkspaceId, projectId: string): SQL | undefined =>
  and(eq(idea.workspaceId, workspaceId), eq(board.projectId, projectId));

/** Ideas added to the project's board per day, whatever became of them. */
export async function projectIdeaDays(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  fromDay: string,
): Promise<DayCount[]> {
  const day = dayOf(idea.createdAt);
  return db
    .select({ day, n: count() })
    .from(idea)
    .innerJoin(board, and(eq(board.workspaceId, workspaceId), eq(board.id, idea.boardId)))
    .where(and(ideasOf(workspaceId, projectId), gte(idea.createdAt, startOf(fromDay))))
    .groupBy(day);
}

const testimonialsOf = (workspaceId: WorkspaceId, projectId: string) =>
  and(
    eq(testimonial.workspaceId, workspaceId),
    eq(testimonial.projectId, projectId),
    ne(testimonial.status, "over_quota"),
  );

/** Testimonials added to the project per day, the owner's own and imports included. */
export async function projectTestimonialDays(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  fromDay: string,
): Promise<DayCount[]> {
  const day = dayOf(testimonial.createdAt);
  return db
    .select({ day, n: count() })
    .from(testimonial)
    .where(
      and(testimonialsOf(workspaceId, projectId), gte(testimonial.createdAt, startOf(fromDay))),
    )
    .groupBy(day);
}

/** Testimonials waiting for the owner's decision. */
export async function pendingTestimonials(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(testimonial)
    .where(and(testimonialsOf(workspaceId, projectId), eq(testimonial.status, "pending")));
  return row?.n ?? 0;
}

export type ActivityItem = {
  id: string;
  createdAt: Date;
  /** Null: they gave none ("Someone"). */
  who: string | null;
} & (
  | { kind: "response" | "signup"; formId: string; formName: string }
  | { kind: "idea"; title: string }
  | { kind: "testimonial" }
);

/**
 * The newest things people sent the project, from every tool, newest first. What the owner
 * added (an idea of their own, a testimonial by hand, an import or a post) is left out.
 */
export async function latestActivity(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  limit: number,
): Promise<ActivityItem[]> {
  // One after the other: they share one connection.
  const responses = await db
    .select({
      id: submission.id,
      createdAt: submission.createdAt,
      who: submission.email,
      formId: submission.formId,
      formName: form.name,
      formKind: form.kind,
    })
    .from(submission)
    .innerJoin(form, and(eq(form.workspaceId, workspaceId), eq(form.id, submission.formId)))
    .where(
      and(
        eq(submission.workspaceId, workspaceId),
        eq(submission.status, "accepted"),
        eq(form.projectId, projectId),
      ),
    )
    .orderBy(desc(submission.createdAt), desc(submission.id))
    .limit(limit);
  const ideas = await db
    .select({
      id: idea.id,
      createdAt: idea.createdAt,
      who: sql<string | null>`coalesce(${voter.name}, ${voter.emailNormalised})`,
      title: idea.title,
    })
    .from(idea)
    .innerJoin(board, and(eq(board.workspaceId, workspaceId), eq(board.id, idea.boardId)))
    .innerJoin(voter, and(eq(voter.workspaceId, workspaceId), eq(voter.id, idea.authorVoterId)))
    .where(ideasOf(workspaceId, projectId))
    .orderBy(desc(idea.createdAt), desc(idea.id))
    .limit(limit);
  const testimonials = await db
    .select({
      id: testimonial.id,
      createdAt: testimonial.createdAt,
      who: testimonial.authorName,
    })
    .from(testimonial)
    .where(
      and(
        testimonialsOf(workspaceId, projectId),
        inArray(testimonial.source, ["form", "response"]),
      ),
    )
    .orderBy(desc(testimonial.createdAt), desc(testimonial.id))
    .limit(limit);
  const items: ActivityItem[] = [
    ...responses.map(({ formKind, ...r }) => ({
      ...r,
      kind: formKind === "waitlist" ? ("signup" as const) : ("response" as const),
    })),
    ...ideas.map((i) => ({ ...i, kind: "idea" as const })),
    ...testimonials.map((t) => ({ ...t, kind: "testimonial" as const })),
  ];
  return items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, limit);
}

export type ProjectDay = DayCount & { projectId: string };

/** Inbox responses of each of the workspace's projects per day, from `fromDay` on. */
export async function workspaceResponseDays(
  workspaceId: WorkspaceId,
  db: Db,
  fromDay: string,
): Promise<ProjectDay[]> {
  const day = dayOf(submission.createdAt);
  return db
    .select({ projectId: form.projectId, day, n: count() })
    .from(submission)
    .innerJoin(form, and(eq(form.workspaceId, workspaceId), eq(form.id, submission.formId)))
    .where(
      and(
        eq(submission.workspaceId, workspaceId),
        eq(submission.status, "accepted"),
        gte(submission.createdAt, startOf(fromDay)),
      ),
    )
    .groupBy(form.projectId, day);
}

/** Ideas and testimonials waiting for the owner's decision, by project; none: not in it. */
export async function workspaceWaiting(
  workspaceId: WorkspaceId,
  db: Db,
): Promise<Map<string, number>> {
  // One after the other: they share one connection.
  const ideas = await db
    .select({ projectId: board.projectId, n: count() })
    .from(idea)
    .innerJoin(board, and(eq(board.workspaceId, workspaceId), eq(board.id, idea.boardId)))
    .where(and(eq(idea.workspaceId, workspaceId), eq(idea.status, "pending")))
    .groupBy(board.projectId);
  const testimonials = await db
    .select({ projectId: testimonial.projectId, n: count() })
    .from(testimonial)
    .where(and(eq(testimonial.workspaceId, workspaceId), eq(testimonial.status, "pending")))
    .groupBy(testimonial.projectId);
  const waiting = new Map<string, number>();
  for (const r of [...ideas, ...testimonials]) {
    waiting.set(r.projectId, (waiting.get(r.projectId) ?? 0) + r.n);
  }
  return waiting;
}
