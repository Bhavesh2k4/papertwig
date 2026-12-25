// A project's Overview (Phase 10): figures and daily series over the last 7, 30 or 90 days,
// beside the same number of days before. Days are UTC, as in a form's analytics. Pure: the
// counts come from db overview.ts. "Responses" is every form's, waitlist signups included, as
// in the plan's limit; visits, starts and completions come from stats_daily (approximate).

export type FormDay = { formId: string; day: string; n: number };
export type FormVisitsDay = {
  formId: string;
  day: string;
  views: number;
  starts: number;
  completions: number;
};
export type DayCount = { day: string; n: number };
export type OverviewForm = { id: string; name: string; waitlist: boolean; live: boolean };

/** One figure: its total now and before (null: nothing to work it out from), and each day. */
export type Figure = {
  now: number | null;
  before: number | null;
  days: (number | null)[];
  previous: (number | null)[];
};

export type FormRow = OverviewForm & {
  visits: number;
  responses: number;
  completion: number | null;
};

export type Overview = {
  /** The days shown (YYYY-MM-DD), oldest first; `previous` in a figure lines up with them. */
  dates: string[];
  visits: Figure;
  responses: Figure;
  /** The two parts of `responses`; they add up to it. */
  forms: Figure;
  waitlist: Figure;
  /** Completions out of starts, in whole percent. */
  completion: Figure;
  ideas: Figure;
  testimonials: Figure;
  /** Forms that are live or had visits or responses, most responses first. */
  rows: FormRow[];
};

const DAY = 86_400_000;

/** `count` UTC days (YYYY-MM-DD) ending today, oldest first. */
export function lastDays(now: Date, count: number): string[] {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Array.from({ length: count }, (_, i) =>
    new Date(today - (count - 1 - i) * DAY).toISOString().slice(0, 10),
  );
}

/** `part` of `whole` in whole percent, at most 100 (blocked events can skew it). */
export const percent = (part: number, whole: number) =>
  whole === 0 ? null : Math.min(100, Math.round((part / whole) * 100));

const total = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

/** Both periods' days in `all` as one row of counts; days outside them are left out. */
function series<R extends { day: string }>(
  all: readonly string[],
  rows: readonly R[],
  n: (row: R) => number,
): number[] {
  const at = new Map(all.map((day, i) => [day, i]));
  const out = all.map(() => 0);
  for (const row of rows) {
    const i = at.get(row.day);
    if (i !== undefined) out[i] = (out[i] ?? 0) + n(row);
  }
  return out;
}

/** A row of counts over both periods, `days` long each, as a figure. */
const counted = (values: number[], days: number): Figure => ({
  now: total(values.slice(days)),
  before: total(values.slice(0, days)),
  days: values.slice(days),
  previous: values.slice(0, days),
});

/** One count over the last `days` days beside the days before: a project's card. */
export const countFigure = (now: Date, days: number, rows: readonly DayCount[]): Figure =>
  counted(
    series(lastDays(now, days * 2), rows, (r) => r.n),
    days,
  );

/** The Analytics tab's three numbers: a form's days beside the days before them. */
export function visitFigures(
  now: Date,
  days: number,
  rows: readonly Omit<FormVisitsDay, "formId">[],
): { visits: Figure; started: Figure; finished: Figure } {
  const of = (key: "views" | "starts" | "completions") =>
    countFigure(
      now,
      days,
      rows.map((r) => ({ day: r.day, n: r[key] })),
    );
  return { visits: of("views"), started: of("starts"), finished: of("completions") };
}

/** One form's last `days` days: responses beside the days before, visits, and how many finished. */
export function formFigures(
  now: Date,
  days: number,
  formId: string,
  data: { responses: readonly FormDay[]; visits: readonly FormVisitsDay[] },
): { responses: Figure; visits: number; completion: number | null } {
  const shown = lastDays(now, days);
  const mine = data.visits.filter((v) => v.formId === formId);
  const sum = (key: "views" | "starts" | "completions") =>
    total(series(shown, mine, (v) => v[key]));
  return {
    responses: countFigure(
      now,
      days,
      data.responses.filter((r) => r.formId === formId),
    ),
    visits: sum("views"),
    completion: percent(sum("completions"), sum("starts")),
  };
}

export function projectOverview(input: {
  now: Date;
  days: number;
  forms: readonly OverviewForm[];
  responses: readonly FormDay[];
  visits: readonly FormVisitsDay[];
  ideas: readonly DayCount[];
  testimonials: readonly DayCount[];
}): Overview {
  const { days, forms } = input;
  const all = lastDays(input.now, days * 2);

  const waitlists = new Set(forms.filter((f) => f.waitlist).map((f) => f.id));
  const n = (row: { n: number }) => row.n;
  const part = (rows: readonly DayCount[]) => counted(series(all, rows, n), days);
  const starts = series(all, input.visits, (v) => v.starts);
  const completions = series(all, input.visits, (v) => v.completions);
  const rates = all.map((_, i) => percent(completions[i] ?? 0, starts[i] ?? 0));
  const rate = (from: number, to: number) =>
    percent(total(completions.slice(from, to)), total(starts.slice(from, to)));

  const rows = forms
    .map((f): FormRow => {
      const { responses, visits, completion } = formFigures(input.now, days, f.id, input);
      return { ...f, visits, responses: responses.now ?? 0, completion };
    })
    .filter((f) => f.live || f.visits > 0 || f.responses > 0)
    .sort(
      (a, b) =>
        b.responses - a.responses || b.visits - a.visits || a.name.localeCompare(b.name, "en"),
    );

  return {
    dates: all.slice(days),
    visits: counted(
      series(all, input.visits, (v) => v.views),
      days,
    ),
    responses: part(input.responses),
    forms: part(input.responses.filter((r) => !waitlists.has(r.formId))),
    waitlist: part(input.responses.filter((r) => waitlists.has(r.formId))),
    completion: {
      now: rate(days, days * 2),
      before: rate(0, days),
      days: rates.slice(days),
      previous: rates.slice(0, days),
    },
    ideas: part(input.ideas),
    testimonials: part(input.testimonials),
    rows,
  };
}

/**
 * How a count moved, in percent; null with none before, when no percentage is honest. A
 * `share` is in percent already: its change is the difference.
 */
export function figureChange(
  { now, before }: Pick<Figure, "now" | "before">,
  share = false,
): number | null {
  if (now === null || before === null) return null;
  if (share) return now - before;
  if (before === 0) return null;
  return Math.round(((now - before) / before) * 100);
}

/** The top of a chart's scale: a round number at or above `n` whose half is whole too. */
export function chartTop(n: number): number {
  if (n <= 10) return Math.max(2, Math.ceil(n / 2) * 2);
  const step = 10 ** Math.floor(Math.log10(n));
  return ([1, 1.6, 2, 3, 4, 5, 6, 8, 10].find((s) => s * step >= n) ?? 10) * step;
}
