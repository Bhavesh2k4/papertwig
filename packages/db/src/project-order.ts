import { sql } from "drizzle-orm";

/**
 * How many projects of the same workspace were made before this one, for core isLocked:
 * after a downgrade the oldest stay live and newer ones are locked. A subquery, so a page's
 * one lookup also says whether the project is live. `listProjects`' order is the same.
 * The outer columns are named with their table: drizzle leaves them bare in a query on one
 * table, where they would mean `earlier`'s own. Use it only where `project` is not aliased.
 */
export const olderProjects =
  sql<number>`(select count(*) from project as earlier where earlier.workspace_id = project.workspace_id and (earlier.created_at, earlier.id) < (project.created_at, project.id))`.mapWith(
    Number,
  );
