import { useMemo, useSyncExternalStore } from "react";

// One number a page load, so the order holds while a visitor goes back and forth.
const SEED = typeof window === "undefined" ? 0 : Math.floor(Math.random() * 2 ** 32);
const never = () => () => {};

/** FNV-1a: the same words and seed always give the same number. */
function hash(text: string): number {
  let h = 2166136261 ^ SEED;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  // Mix the last characters in, or ids that differ only there stay in order.
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return (h ^ (h >>> 13)) >>> 0;
}

/**
 * The options in another order for each visitor, when `on`. The server draws them as the owner
 * wrote them and the browser shuffles once it runs, so the two agree.
 */
export function useShuffled<T extends { id: string }>(
  options: readonly T[],
  on: boolean,
  question: string,
): readonly T[] {
  const ready = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  return useMemo(
    () =>
      on && ready
        ? [...options].sort((a, b) => hash(question + a.id) - hash(question + b.id))
        : options,
    [options, on, ready, question],
  );
}
