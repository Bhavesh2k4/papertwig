import { sql } from "drizzle-orm";
import { inAccountOf } from "./account.ts";

/**
 * How many projects of the same account (all the workspaces of this project's workspace's
 * owner; Phase 6b slice 1) were made before this one, for core isLocked: after a downgrade
 * the oldest stay live and newer ones are locked. A subquery, so a page's one lookup also
 * says whether the project is live. The outer columns are named with their table: drizzle
 * leaves them bare in a query on one table, where they would mean `earlier`'s own. Use it
 * only where `project` is not aliased.
 */
export const olderProjects =
  sql<number>`(select count(*) from project as earlier where ${inAccountOf(sql`earlier.workspace_id`, sql`project.workspace_id`)} and (earlier.created_at, earlier.id) < (project.created_at, project.id))`.mapWith(
    Number,
  );
