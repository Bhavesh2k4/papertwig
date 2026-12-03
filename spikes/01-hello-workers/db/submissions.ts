import { and, desc, eq, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import type { Answers } from "../lib/submission.ts";
import type { Db } from "./pings.ts";
import { type SpikeSubmission, spikeProject, spikeSubmission } from "./schema.ts";

// Inserts only if the project belongs to workspaceId (INSERT ... SELECT), so a caller
// cannot write into another workspace's project. Returns null when it does not.
export async function insertSubmission(
  workspaceId: string,
  db: Db,
  projectId: string,
  answers: Answers,
): Promise<SpikeSubmission | null> {
  const rows = await db
    .insert(spikeSubmission)
    .select(
      db
        .select({
          id: sql`${uuidv7()}::uuid`.as("id"),
          workspaceId: spikeProject.workspaceId,
          projectId: spikeProject.id,
          answers: sql`${JSON.stringify(answers)}::jsonb`.as("answers"),
          createdAt: sql`now()`.as("created_at"),
        })
        .from(spikeProject)
        .where(and(eq(spikeProject.id, projectId), eq(spikeProject.workspaceId, workspaceId))),
    )
    .returning();
  return rows[0] ?? null;
}

export async function listSubmissions(workspaceId: string, db: Db, limit = 50): Promise<SpikeSubmission[]> {
  return db
    .select()
    .from(spikeSubmission)
    .where(eq(spikeSubmission.workspaceId, workspaceId))
    .orderBy(desc(spikeSubmission.createdAt))
    .limit(limit);
}
