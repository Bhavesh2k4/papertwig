import { z } from "zod";
import type { FormDefinition } from "./form.ts";
import { FORM_LIMITS, isSafeId } from "./form-rules.ts";
import { FORM_SLUG_MAX, SLUG_PATTERN } from "./project-rules.ts";
import { WALL_SLUG_MAX } from "./testimonial-wall.ts";

// Form analytics (Phase 5 slice 7; ARCHITECTURE.md, Views and form funnel). Each event is
// one Analytics Engine data point with IDs only: never an address, user agent or answer.
// The jobs Worker rolls them up into `stats_daily` once an hour; raw events never reach
// Postgres. Counts are approximate (sampling, blocked requests, bots).
//
// - view: the form was shown, open, in a browser that runs scripts
// - start: the visitor's first answer
// - seen: a question was on screen (one point per question)
// - passed: the visitor got past it with Next or Submit (one point per question)
// - complete: the server accepted a response (not spam)
//
// Drop-off for a question is seen minus passed, so it holds with logic jumps and in every
// layout. Data point layout: index1 the form (Analytics Engine samples per index), blob1
// workspace, blob2 form, blob3 kind, blob4 question id or "", blob5 the resource type.
//
// Walls (Phase 8 exit gate): a testimonial wall's page, hosted or embedded, reports a view
// only. Its point has index1 and blob2 the wall, blob5 "wall". Points written before blob5
// existed have it empty: forms. Wall views go to `stats_daily` as resource type `wall`.

export const BROWSER_EVENTS = ["view", "start", "seen", "passed"] as const;
export const FORM_EVENTS = [...BROWSER_EVENTS, "complete"] as const;
export type FormEventKind = (typeof FORM_EVENTS)[number];

/** Largest body the events route reads: 100 question ids of 32 characters fit easily. */
export const EVENTS_BODY_BYTES = 8 * 1024;

const Slug = z.string().max(FORM_SLUG_MAX).regex(SLUG_PATTERN);
const QuestionIds = z.array(z.string().refine(isSafeId)).min(1).max(FORM_LIMITS.questions);

const WallSlug = z.string().max(WALL_SLUG_MAX).regex(SLUG_PATTERN);

/**
 * What a form's page (or a wall's: a view only) sends to `POST /api/events`. The
 * workspace is never part of it.
 */
export const FormEventBody = z.union([
  z.strictObject({ form: Slug, kind: z.enum(["view", "start"]) }),
  z.strictObject({ form: Slug, kind: z.enum(["seen", "passed"]), questions: QuestionIds }),
  z.strictObject({ wall: WallSlug, kind: z.literal("view") }),
]);
export type FormEventBody = z.infer<typeof FormEventBody>;

export type EventDataPoint = {
  indexes: [string];
  blobs: [string, string, string, string, "form" | "wall"];
  doubles: [number];
};

/** The data points for one event: one per question for seen and passed, else one. */
export function eventDataPoints(
  workspaceId: string,
  formId: string,
  kind: FormEventKind,
  questions: readonly string[] = [],
): EventDataPoint[] {
  const point = (question: string): EventDataPoint => ({
    indexes: [formId],
    blobs: [workspaceId, formId, kind, question, "form"],
    doubles: [1],
  });
  if (kind === "seen" || kind === "passed") return questions.map(point);
  return [point("")];
}

/** A wall's view (Phase 8 exit gate): one point, for the wall and its workspace. */
export function wallViewPoint(workspaceId: string, wallId: string): EventDataPoint {
  return { indexes: [wallId], blobs: [workspaceId, wallId, "view", "", "wall"], doubles: [1] };
}

// --- Rollup (jobs Worker) ----------------------------------------------------------------

/** The hourly rollup runs in the minute task at this minute past each hour. */
export const ROLLUP_MINUTE = 7;
/**
 * Rows per query page, and the most pages one run reads: each page is a request, and the
 * minute task shares the Free plan's 50 per run with webhook sends (jobs index.ts).
 */
export const ROLLUP_PAGE_ROWS = 10_000;
export const ROLLUP_MAX_PAGES = 5;

const DATASET = /^[a-z][a-z0-9_]{0,63}$/;

/** Yesterday and today so far (UTC): a run rebuilds both, catching late data points. */
export function rollupWindow(now: Date): { since: Date; until: Date } {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return { since: new Date(today - 86_400_000), until: now };
}

/**
 * One page of the rollup for the Analytics SQL binding. The dataset name cannot be a
 * parameter, so it must match DATASET (it comes from the Worker's config, never input).
 * COUNT(*) is weighted for sampling by the SQL API itself. Columns are never renamed: the
 * SQL API drops a plain column given an alias (`blob1 AS x` comes back without it) and
 * refuses the alias in GROUP BY, so only expressions (day, n) get one; RollupRow names them.
 */
export function rollupQuery(
  dataset: string,
  window: { since: Date; until: Date },
  page: number,
): { query: string; params: Record<string, string> } {
  if (!DATASET.test(dataset)) throw new Error("Invalid Analytics Engine dataset name");
  if (!Number.isInteger(page) || page < 0) throw new Error("Invalid rollup page");
  const query = `SELECT toDate(timestamp) AS day, blob1, blob2, blob3, blob4, blob5, COUNT(*) AS n
FROM events.analyticsEngine.${dataset}
WHERE timestamp >= $since AND timestamp < $until
GROUP BY day, blob1, blob2, blob3, blob4, blob5
ORDER BY day, blob1, blob2, blob3, blob4, blob5
LIMIT ${ROLLUP_PAGE_ROWS} OFFSET ${page * ROLLUP_PAGE_ROWS}`;
  return {
    query,
    params: { since: window.since.toISOString(), until: window.until.toISOString() },
  };
}

// ClickHouse may send 64-bit numbers as strings; sampled counts may have a fraction.
const Count = z
  .union([z.number(), z.string().regex(/^\d+(\.\d+)?$/)])
  .transform(Number)
  .pipe(z.number().finite().nonnegative());

/** A row as the SQL API sends it: the data point's blobs by position (eventDataPoints). */
const RollupRow = z
  .object({
    day: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}/)
      .transform((s) => s.slice(0, 10)),
    blob1: z.string().min(1).max(64),
    blob2: z.uuid(),
    blob3: z.enum(FORM_EVENTS),
    blob4: z.string().refine((v) => v === "" || isSafeId(v)),
    /** Empty in points from before walls were counted: those are forms. */
    blob5: z.enum(["", "form", "wall"]).default(""),
    n: Count,
  })
  .transform(({ day, blob1, blob2, blob3, blob4, blob5, n }) => ({
    day,
    workspace_id: blob1,
    form_id: blob2,
    kind: blob3,
    question_id: blob4,
    resource: blob5 === "wall" ? ("wall" as const) : ("form" as const),
    n,
  }));

export type QuestionCounts = Record<string, { seen: number; passed: number }>;

/** One form's counts for one UTC day, as `stats_daily` keeps them. */
export type DailyStats = {
  workspaceId: string;
  formId: string;
  day: string;
  views: number;
  starts: number;
  completions: number;
  questions: QuestionCounts;
};

/** One wall's views for one UTC day (Phase 8 exit gate), as `stats_daily` keeps them. */
export type WallDailyViews = { workspaceId: string; wallId: string; day: string; views: number };

/**
 * The rollup's rows as one entry per form and day, and per wall and day; rows of the wrong
 * shape (a wall's other than a view) are dropped.
 */
export function dailyStats(rows: readonly unknown[]): {
  stats: DailyStats[];
  walls: WallDailyViews[];
  dropped: number;
} {
  const byKey = new Map<string, DailyStats>();
  const walls = new Map<string, WallDailyViews>();
  let dropped = 0;
  for (const raw of rows) {
    const parsed = RollupRow.safeParse(raw);
    if (!parsed.success) {
      dropped++;
      continue;
    }
    const r = parsed.data;
    if (r.resource === "wall") {
      if (r.kind !== "view" || r.question_id !== "") {
        dropped++;
        continue;
      }
      const key = `${r.workspace_id}/${r.form_id}/${r.day}`;
      const w = walls.get(key) ?? {
        workspaceId: r.workspace_id,
        wallId: r.form_id,
        day: r.day,
        views: 0,
      };
      w.views += Math.round(r.n);
      walls.set(key, w);
      continue;
    }
    const key = `${r.workspace_id}/${r.form_id}/${r.day}`;
    let s = byKey.get(key);
    if (!s) {
      s = {
        workspaceId: r.workspace_id,
        formId: r.form_id,
        day: r.day,
        views: 0,
        starts: 0,
        completions: 0,
        questions: {},
      };
      byKey.set(key, s);
    }
    const n = Math.round(r.n);
    if (r.kind === "view") s.views += n;
    else if (r.kind === "start") s.starts += n;
    else if (r.kind === "complete") s.completions += n;
    else if (r.question_id !== "") {
      const q = s.questions[r.question_id] ?? { seen: 0, passed: 0 };
      q[r.kind] += n;
      s.questions[r.question_id] = q;
    } else dropped++;
  }
  return { stats: [...byKey.values()], walls: [...walls.values()], dropped };
}

// --- Report (app) --------------------------------------------------------------------------

export const ANALYTICS_RANGES = [7, 30, 90] as const;
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];

/** `?days=` on the Analytics tab; anything else is 30. */
export function analyticsRange(value: unknown): AnalyticsRange {
  return ANALYTICS_RANGES.find((r) => String(r) === value) ?? 30;
}

/** The first UTC day (YYYY-MM-DD) of the last `days` days, today included. */
export function rangeStart(now: Date, days: AnalyticsRange): string {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return new Date(today - (days - 1) * 86_400_000).toISOString().slice(0, 10);
}

/** A stored `questions` value, read defensively: anything malformed counts as nothing. */
export function readQuestionCounts(value: unknown): QuestionCounts {
  const out: QuestionCounts = {};
  if (typeof value !== "object" || value === null || Array.isArray(value)) return out;
  for (const [id, c] of Object.entries(value)) {
    if (!isSafeId(id) || typeof c !== "object" || c === null) continue;
    const { seen, passed } = c as { seen?: unknown; passed?: unknown };
    out[id] = { seen: count(seen), passed: count(passed) };
  }
  return out;
}

const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);

export type StatsDay = {
  views: number;
  starts: number;
  completions: number;
  questions: QuestionCounts;
};

export type FunnelQuestion = {
  id: string;
  label: string;
  /** Not in the live version any more: its counts are from earlier days. */
  removed: boolean;
  seen: number;
  passed: number;
  dropOff: number;
  /** Share of those who saw it and left there, 0 to 1; null when nobody saw it. */
  dropOffRate: number | null;
};

export type FormFunnel = {
  views: number;
  starts: number;
  completions: number;
  /** Completions over starts, 0 to 1 (capped: blocked events can skew it); null with none. */
  completionRate: number | null;
  questions: FunnelQuestion[];
};

/**
 * The Analytics tab's figures for a range of days: totals, and each question of the live
 * version in its order, then any other question that has counts, marked removed.
 */
export function formFunnel(
  def: Pick<FormDefinition, "questions"> | null,
  days: readonly StatsDay[],
): FormFunnel {
  let views = 0;
  let starts = 0;
  let completions = 0;
  const totals = new Map<string, { seen: number; passed: number }>();
  for (const d of days) {
    views += d.views;
    starts += d.starts;
    completions += d.completions;
    for (const [id, c] of Object.entries(d.questions)) {
      const t = totals.get(id) ?? { seen: 0, passed: 0 };
      t.seen += c.seen;
      t.passed += c.passed;
      totals.set(id, t);
    }
  }
  const row = (id: string, label: string, removed: boolean): FunnelQuestion => {
    const { seen, passed } = totals.get(id) ?? { seen: 0, passed: 0 };
    const dropOff = Math.max(0, seen - passed);
    return { id, label, removed, seen, passed, dropOff, dropOffRate: seen ? dropOff / seen : null };
  };
  const live = def?.questions ?? [];
  const known = new Set(live.map((q) => q.id));
  const questions = [
    ...live.map((q) => row(q.id, q.label.trim() || "Untitled question", false)),
    ...[...totals.keys()]
      .filter((id) => !known.has(id))
      .map((id) => row(id, "Removed question", true)),
  ];
  const completionRate = starts ? Math.min(1, completions / starts) : null;
  return { views, starts, completions, completionRate, questions };
}

/**
 * The questions most people left at, to point out: three at most, and at most a third of them,
 * so a short form does not have every question marked.
 */
export function mostLeft(questions: readonly FunnelQuestion[]): ReadonlySet<string> {
  const live = questions.filter((q) => !q.removed);
  return new Set(
    live
      .filter((q) => q.dropOff > 0)
      .sort((a, b) => b.dropOff - a.dropOff)
      .slice(0, Math.min(3, Math.ceil(live.length / 3)))
      .map((q) => q.id),
  );
}
