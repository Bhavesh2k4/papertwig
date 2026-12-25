import type { SavedAnswers } from "@papertwig/ui/form";

// A visitor's unfinished answers, kept in their own browser and nowhere else (owner,
// 2026-12-25; paid plans), so a reload or a closed tab loses nothing. For a week, for the same
// version of the form, and gone once the answers are sent.

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
type Kept = { version: string; at: number; answers: Record<string, unknown>; page: number };
type Box = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** `box` is asked for each time: a browser that blocks storage throws on touching it. */
export function savedAnswers(
  formSlug: string,
  version: string,
  box: () => Box,
  now: () => number = Date.now,
): SavedAnswers {
  const key = `papertwig:answers:${formSlug}`;
  const quietly = <T>(fn: (b: Box) => T): T | null => {
    try {
      return fn(box());
    } catch {
      return null;
    }
  };
  const clear = () => void quietly((b) => b.removeItem(key));
  return {
    load() {
      const kept: unknown = quietly((b) => JSON.parse(b.getItem(key) ?? "null"));
      if (kept === null) return null;
      if (
        isObject(kept) &&
        kept.version === version &&
        typeof kept.at === "number" &&
        now() - kept.at < WEEK_MS &&
        isObject(kept.answers) &&
        typeof kept.page === "number"
      )
        return { answers: kept.answers, page: kept.page };
      clear();
      return null;
    },
    save({ answers, page }) {
      const kept: Kept = { version, at: now(), answers, page };
      quietly((b) => b.setItem(key, JSON.stringify(kept)));
    },
    clear,
  };
}
