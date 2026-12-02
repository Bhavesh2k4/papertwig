import { and, eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { uuidv7 } from "uuidv7";
import { type SpikePing, spikePing } from "./schema.ts";

export type Db = NodePgDatabase;

export async function insertPing(workspaceId: string, db: Db, body: string): Promise<SpikePing> {
  const [row] = await db.insert(spikePing).values({ id: uuidv7(), workspaceId, body }).returning();
  if (!row) throw new Error("insert returned no row");
  return row;
}

export async function getPing(workspaceId: string, db: Db, id: string): Promise<SpikePing | null> {
  const rows = await db
    .select()
    .from(spikePing)
    .where(and(eq(spikePing.workspaceId, workspaceId), eq(spikePing.id, id)))
    .limit(1);
  return rows[0] ?? null;
}
