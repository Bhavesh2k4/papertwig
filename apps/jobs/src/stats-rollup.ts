import {
  type DailyStats,
  dailyStats,
  ROLLUP_MAX_PAGES,
  ROLLUP_PAGE_ROWS,
  rollupQuery,
  rollupWindow,
} from "@papertwig/core/form-events";
import { log } from "@papertwig/platform/log";

// Form analytics rollup (Phase 5 slice 7; core form-events.ts). Once an hour the minute
// task reads yesterday's and today's events from Analytics Engine, a page at a time, and
// replaces those days' rows in stats_daily, so a second run changes nothing. A failed query
// writes nothing; the next hour tries again. Its own file, with the query and the database
// passed in, so it is tested without Workers.

export type RollupDeps = {
  dataset: string;
  query: (request: { query: string; params: Record<string, string> }) => Promise<{
    data: unknown[];
  }>;
  save: (stats: DailyStats[]) => Promise<number>;
  now: () => Date;
};

export type RollupResult =
  | { ok: true; rows: number; written: number; dropped: number; truncated: boolean }
  | { ok: false };

export async function rollUpFormStats(deps: RollupDeps): Promise<RollupResult> {
  const window = rollupWindow(deps.now());
  const rows: unknown[] = [];
  let truncated = false;
  try {
    for (let page = 0; ; page++) {
      if (page === ROLLUP_MAX_PAGES) {
        truncated = true;
        break;
      }
      const { data } = await deps.query(rollupQuery(deps.dataset, window, page));
      rows.push(...data);
      if (data.length < ROLLUP_PAGE_ROWS) break;
    }
  } catch (err) {
    const retryable = (err as { retryable?: unknown } | null)?.retryable === true;
    // The SQL API's message says what it refused (a column, a function); it holds the query
    // and IDs at most, never an address or an answer.
    log.error("stats.rollup", {
      error: err instanceof Error ? err.name : "unknown",
      message: err instanceof Error ? err.message.slice(0, 300) : "",
      retryable,
    });
    return { ok: false };
  }
  const { stats, dropped } = dailyStats(rows);
  // Cut short, the last form and day read may be missing rows: keep its stored row instead.
  const kept = truncated ? withoutLast(stats, rows.at(-1)) : stats;
  const written = await deps.save(kept);
  const result = { ok: true as const, rows: rows.length, written, dropped, truncated };
  if (truncated) log.warn("stats.rollup", result);
  else log.info("stats.rollup", result);
  return result;
}

// The row's columns as the SQL API names them (core rollupQuery): blob1 workspace, blob2 form.
function withoutLast(stats: DailyStats[], last: unknown): DailyStats[] {
  const r = last as { blob1?: unknown; blob2?: unknown; day?: unknown } | undefined;
  const day = typeof r?.day === "string" ? r.day.slice(0, 10) : null;
  return stats.filter(
    (s) => !(s.workspaceId === r?.blob1 && s.formId === r?.blob2 && s.day === day),
  );
}
