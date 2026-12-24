// Small, framework-free helpers for the dashboard's summaries (UI refresh): relative
// times and initials. No Zod, so client components may import it.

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

/** Up to two initials for an avatar fallback. */
export function initials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => !w.includes("@"));
  const letters = words.slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "");
  return letters.join("") || "?";
}
