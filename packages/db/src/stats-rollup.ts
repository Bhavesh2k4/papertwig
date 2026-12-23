import type { DailyStats, WallDailyViews } from "@papertwig/core/form-events";
import { sql } from "drizzle-orm";
import type { Db } from "./outbox.ts";
import { form } from "./schema/form.ts";
import { statsDaily } from "./schema/stats.ts";
import { testimonialWall } from "./schema/testimonial.ts";

// The jobs Worker's hourly rollup of form analytics (Phase 5 slice 7) and wall views
// (Phase 8 exit gate) into `stats_daily`.
// Not a tenant repository: one run covers every workspace with events. A row is written
// only when its form exists in the workspace the event named, so an event for a deleted
// form (or a form id under the wrong workspace) is dropped here; the pages Worker took both
// ids from the host and the live form, never from the visitor.

const CHUNK = 500;
const INT_MAX = 2_147_483_647;
const cap = (n: number) => Math.min(INT_MAX, Math.max(0, Math.round(n)));

/** Replaces each form's row for each day given. Returns how many rows were written. */
export async function saveDailyStats(db: Db, stats: readonly DailyStats[]): Promise<number> {
  let written = 0;
  for (let i = 0; i < stats.length; i += CHUNK) {
    const rows = stats.slice(i, i + CHUNK).map((s) => ({
      workspace_id: s.workspaceId,
      form_id: s.formId,
      day: s.day,
      views: cap(s.views),
      starts: cap(s.starts),
      completions: cap(s.completions),
      questions: s.questions,
    }));
    const result = await db.execute(sql`
      insert into ${statsDaily} (workspace_id, resource_type, resource_id, day, views, starts,
        completions, questions)
      select v.workspace_id, 'form', v.form_id, v.day, v.views, v.starts, v.completions,
        v.questions
      from jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) as v(workspace_id text,
        form_id uuid, day date, views integer, starts integer, completions integer,
        questions jsonb)
      join ${form} on ${form.id} = v.form_id and ${form.workspaceId} = v.workspace_id
      on conflict on constraint stats_daily_resource_day do update set
        views = excluded.views, starts = excluded.starts, completions = excluded.completions,
        questions = excluded.questions, updated_at = now()`);
    written += result.rowCount ?? 0;
  }
  return written;
}

/**
 * Replaces each wall's views for each day given (Phase 8 exit gate), only for a wall that
 * exists in the workspace the event named, as for forms. Returns how many rows were written.
 */
export async function saveWallViews(db: Db, walls: readonly WallDailyViews[]): Promise<number> {
  let written = 0;
  for (let i = 0; i < walls.length; i += CHUNK) {
    const rows = walls.slice(i, i + CHUNK).map((w) => ({
      workspace_id: w.workspaceId,
      wall_id: w.wallId,
      day: w.day,
      views: cap(w.views),
    }));
    const result = await db.execute(sql`
      insert into ${statsDaily} (workspace_id, resource_type, resource_id, day, views)
      select v.workspace_id, 'wall', v.wall_id, v.day, v.views
      from jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) as v(workspace_id text,
        wall_id uuid, day date, views integer)
      join ${testimonialWall} on ${testimonialWall.id} = v.wall_id
        and ${testimonialWall.workspaceId} = v.workspace_id
      on conflict on constraint stats_daily_resource_day do update set
        views = excluded.views, updated_at = now()`);
    written += result.rowCount ?? 0;
  }
  return written;
}
