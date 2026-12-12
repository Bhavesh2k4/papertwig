// Small, framework-free helpers for the dashboard's summaries (UI refresh): the Home time
// range, relative times and the greeting. No Zod, so client components may import it.

export const HOME_RANGES = [
  { key: "week", label: "this week" },
  { key: "month", label: "this month" },
  { key: "all", label: "since you started" },
] as const;

export type HomeRange = (typeof HOME_RANGES)[number]["key"];

/** The range in a URL query, or "week" for anything else. */
export function parseHomeRange(value: unknown): HomeRange {
  return HOME_RANGES.some((r) => r.key === value) ? (value as HomeRange) : "week";
}

/** Start of the range in UTC: Monday 00:00 for a week, the 1st for a month, null for all. */
export function rangeStart(range: HomeRange, now: Date): Date | null {
  if (range === "all") return null;
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  if (range === "month") return new Date(Date.UTC(y, m, 1));
  const sinceMonday = (now.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(y, m, now.getUTCDate() - sinceMonday));
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const dateOnly = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

/** "Just now", "2 min ago", "3 hours ago", "Yesterday", "4 days ago", then a date (UTC). */
export function timeAgo(then: Date, now: Date): string {
  const ms = Math.max(0, now.getTime() - then.getTime());
  if (ms < MINUTE) return "Just now";
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)} min ago`;
  if (ms < DAY) {
    const h = Math.floor(ms / HOUR);
    return h === 1 ? "1 hour ago" : `${h} hours ago`;
  }
  if (ms < 2 * DAY) return "Yesterday";
  if (ms < 7 * DAY) return `${Math.floor(ms / DAY)} days ago`;
  return dateOnly.format(then);
}

/** Greeting for a local hour (0 to 23). */
export function greeting(hour: number): string {
  if (hour < 5 || hour >= 18) return "Good evening";
  if (hour < 12) return "Good morning";
  return "Good afternoon";
}

/** The first word of a person's name, or "" when the name is blank or an email address. */
export function firstName(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? "";
  return first.includes("@") ? "" : first;
}

/** Up to two initials for an avatar fallback. */
export function initials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => !w.includes("@"));
  const letters = words.slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "");
  return letters.join("") || "?";
}
