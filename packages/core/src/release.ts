// What a plan's limit held back, and what gives it back (Phase 9 slice 5; PRODUCT.md "Past a
// limit"). The arithmetic only; packages/db release.ts, held-email.ts and
// testimonial-release.ts apply it. Locked responses (`over_quota`) wait for an upgrade; a new
// month unlocks none (owner, 2026-12-24).

/** Visitors' testimonials kept hidden past the plan's, per account; then the form refuses. */
export const HIDDEN_TESTIMONIALS_MAX = 1_000;

/** A signup unlocked longer than this after it came gets no confirmation email. */
export const HELD_EMAIL_DAYS = 60;

/** Views at this many times the plan's raise one alert a month to us (usage.views_alert). */
export const VIEWS_ALERT_TIMES = 3;

export type LockedMonth = {
  /** "2026-12": the month the responses came in. */
  period: string;
  /** Responses the account counted that month, locked ones included. */
  used: number;
  /** Of those, the ones still locked. */
  locked: number;
};

/** The next locked responses to show: `count` of the oldest that came in in `period`. */
export type ReleaseStep = { period: string; count: number };

/**
 * What to show next, the oldest month first, or null when nothing fits. Each month shows up
 * to `limit` (the plan's responses a month as it is now; null: all, on a plan that locks
 * none). They were counted when they came, so showing them counts nothing again.
 */
export function nextRelease(
  limit: number | null,
  months: readonly LockedMonth[],
): ReleaseStep | null {
  for (const m of [...months].sort((a, b) => (a.period < b.period ? -1 : 1))) {
    const shown = Math.max(0, m.used - m.locked);
    const count = limit === null ? m.locked : Math.min(m.locked, limit - shown);
    if (count > 0) return { period: m.period, count };
  }
  return null;
}
