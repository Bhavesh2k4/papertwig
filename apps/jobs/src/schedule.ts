import { ROLLUP_MINUTE } from "@papertwig/core/form-events";

// When the jobs Worker's regular checks run (DECISIONS 2026-12-18). Each check wakes the
// database, and Neon's free plan counts every hour it is awake, so with nobody using
// Papertwig they run CHECK_EVERY_MINUTES apart (the Worker's setting in
// cloudflare.config.ts; 60 unless changed), all in the same minute as the hourly analytics
// rollup. Lower it once paying for more database time is worth faster safety nets.
// Webhooks, waitlist positions and new custom domains don't wait for a check: queue
// messages start them.

/** The minute of the hour every check run includes: the analytics rollup's. */
export const CHECK_MINUTE = ROLLUP_MINUTE;

/** Allowed values: the whole minutes that divide an hour. */
export const CHECK_EVERY_CHOICES = [1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30, 60] as const;
export const DEFAULT_CHECK_EVERY = 60;

/** The setting as a number; null when it is set to something not allowed. */
export function parseCheckEvery(raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === "") return DEFAULT_CHECK_EVERY;
  const n = Number(raw.trim());
  return (CHECK_EVERY_CHOICES as readonly number[]).includes(n) ? n : null;
}

/**
 * HELD_EMAILS_PER_HOUR and INVITE_EMAILS_PER_DAY (the Worker's settings): how many unlocked
 * signups' confirmation emails go out an hour, and how many testimonial invites a day, for all
 * customers together; null when it isn't a whole number up to 1000.
 */
export function parseEmailCount(raw: string | undefined): number | null {
  if (!raw || !/^\d{1,4}$/.test(raw)) return null;
  const n = Number(raw);
  return n <= 1000 ? n : null;
}

/** True in the minutes the regular checks run. */
export function isCheckRun(at: Date, every: number): boolean {
  return at.getUTCMinutes() % every === CHECK_MINUTE % every;
}

/** True once an hour, in a check run, for the hourly-only work. */
export function isHourlyRun(at: Date): boolean {
  return at.getUTCMinutes() === CHECK_MINUTE;
}

/** A queue message can wait at most this long (Cloudflare Queues' limit). */
const MAX_DELAY_S = 24 * 3600;

/**
 * Queue delays, in seconds, to wake up for these retry times: rounded up to whole minutes,
 * one per minute however many retries fall in it, between 1 second and Queues' limit.
 */
export function wakeDelays(retryAt: readonly Date[], now: Date): number[] {
  const delays = new Set<number>();
  for (const at of retryAt) {
    const minutes = Math.max(0, Math.ceil((at.getTime() - now.getTime()) / 60_000));
    delays.add(Math.min(MAX_DELAY_S, Math.max(1, minutes * 60)));
  }
  return [...delays].sort((a, b) => a - b);
}
