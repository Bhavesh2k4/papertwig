// What a plan's limit held back, and what gives it back (Phase 9 slice 5; PRODUCT.md "Past a
// limit"). The arithmetic only; packages/db release.ts, held-email.ts and
// testimonial-release.ts apply it. Locked responses (`over_quota`) wait for an upgrade; a new
// month unlocks them only on the largest plan, which has none above it (owner, 2026-12-24).

/**
 * Of a new month's limit, the most that goes to what earlier months held back: confirmation
 * emails not sent, and on the largest plan locked responses. The rest stays free for what
 * comes in new.
 */
export const RETURNED_SHARE = 0.5;

/** Visitors' testimonials kept hidden past the plan's, per account; then the form refuses. */
export const HIDDEN_TESTIMONIALS_MAX = 1_000;

/** A confirmation email held back longer than this after the signup or vote never goes. */
export const HELD_EMAIL_DAYS = 60;

/** Views at this many times the plan's raise one alert a month to us (usage.views_alert). */
export const VIEWS_ALERT_TIMES = 3;

export type HiddenMonth = {
  /** "2026-12": the month the responses came in. */
  period: string;
  /** Responses the account counted that month. */
  used: number;
  /** Responses that came in that month and are still hidden. */
  hidden: number;
};

export type HiddenResponses = {
  /** The plan's responses a month, as it is now. */
  limit: number;
  /** Whether a new month unlocks earlier ones': only on a plan with none above it. */
  monthly: boolean;
  /** The month now. */
  period: string;
  /** Responses counted this month: new ones, and hidden ones it gave back. */
  used: number;
  /** Of `used`, the hidden ones from earlier months it gave back. */
  returned: number;
  /** Every month with responses still hidden, in any order. */
  months: readonly HiddenMonth[];
};

/**
 * The next hidden responses to show, oldest first. `own`: ones that came in in `period`,
 * which that month's own count now has room for (an upgrade); they were counted when they
 * came, so they count no more. `returned`: ones from months before this one, which this
 * month's count pays for.
 */
export type ReleaseStep = { kind: "own" | "returned"; period: string; count: number };

/** What to show next, or null when nothing more fits for now. */
export function nextRelease(account: HiddenResponses): ReleaseStep | null {
  const { limit, monthly, period, used, returned } = account;
  const months = [...account.months].sort((a, b) => (a.period < b.period ? -1 : 1));
  // Shown of a month: what it counted less what is still hidden of it.
  const room = (counted: number, hidden: number) => limit - Math.max(0, counted - hidden);
  for (const m of months) {
    const count = Math.min(m.hidden, room(m.used, m.hidden));
    if (count > 0) return { kind: "own", period: m.period, count };
  }
  if (!monthly) return null;
  const now = months.find((m) => m.period === period);
  const earlier = months.reduce((n, m) => (m.period < period ? n + m.hidden : n), 0);
  const count = Math.min(
    earlier,
    room(used, now?.hidden ?? 0),
    Math.floor(limit * RETURNED_SHARE) - returned,
  );
  return count > 0 ? { kind: "returned", period, count } : null;
}
