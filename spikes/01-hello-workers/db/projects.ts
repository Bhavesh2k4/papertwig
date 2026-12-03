import { eq } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { Slug } from "../lib/snapshot.ts";
import type { Db } from "./pings.ts";
import { type SpikeProject, spikeProject } from "./schema.ts";

export async function insertProject(workspaceId: string, db: Db, slug: string): Promise<SpikeProject> {
  const [row] = await db.insert(spikeProject).values({ id: uuidv7(), workspaceId, slug }).returning();
  if (!row) throw new Error("insert returned no row");
  return row;
}

// Global lookup (docs/ARCHITECTURE.md allows host and slug lookups): public routes have no
// workspace until the subdomain is resolved. The workspace comes from the row returned.
export async function resolveProjectBySlug(db: Db, slug: string): Promise<SpikeProject | null> {
  if (!Slug.safeParse(slug).success) return null;
  const rows = await db.select().from(spikeProject).where(eq(spikeProject.slug, slug)).limit(1);
  return rows[0] ?? null;
}
