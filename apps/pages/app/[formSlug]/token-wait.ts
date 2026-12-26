// The spam check's token, for a visitor who submits before the check has finished (owner,
// 2026-12-25): the answers wait for it and go by themselves, so nobody has to press twice.

export type TokenWait = {
  /** The check's newest token, or null while there is none. */
  set: (token: string | null) => void;
  /** The token now, or once it comes; null when `ms` go by without one. */
  get: (ms: number) => Promise<string | null>;
};

export function tokenWait(): TokenWait {
  let token: string | null = null;
  const waiting = new Set<(token: string | null) => void>();
  return {
    set(next) {
      token = next;
      if (next === null) return;
      for (const done of waiting) done(next);
      waiting.clear();
    },
    get(ms) {
      if (token !== null) return Promise.resolve(token);
      return new Promise((resolve) => {
        const done = (t: string | null) => {
          clearTimeout(timer);
          waiting.delete(done);
          resolve(t);
        };
        const timer = setTimeout(() => done(null), ms);
        waiting.add(done);
      });
    },
  };
}
