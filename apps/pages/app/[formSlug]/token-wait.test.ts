import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tokenWait } from "./token-wait.ts";

describe("tokenWait", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("gives a token that is already there at once", async () => {
    const w = tokenWait();
    w.set("a");
    expect(await w.get(1000)).toBe("a");
  });

  it("waits for one that comes later, past a check that failed first", async () => {
    const w = tokenWait();
    const got = w.get(1000);
    w.set(null);
    await vi.advanceTimersByTimeAsync(500);
    w.set("b");
    expect(await got).toBe("b");
  });

  it("gives up after the time, and an expired token is never handed out", async () => {
    const w = tokenWait();
    w.set("old");
    w.set(null);
    const got = w.get(1000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await got).toBeNull();
    w.set("late");
    expect(await w.get(1000)).toBe("late");
  });
});
