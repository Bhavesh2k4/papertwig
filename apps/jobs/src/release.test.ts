import { RELEASE_NOW } from "@papertwig/core";
import type { Released } from "@papertwig/db/release";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WEBHOOKS_SEND } from "./handlers.ts";
import { RELEASE_STEPS, releaseHidden, sendHeldEmails } from "./release.ts";

// The jobs Worker's side of a release: turns between accounts, the run's limit, and what it
// sends to the queue. The database's side: packages/db release.db.test.ts and its neighbours.

let logged: string[];
beforeEach(() => {
  logged = [];
  for (const level of ["info", "error"] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => void logged.push(args.join(" ")));
  }
});
afterEach(() => vi.restoreAllMocks());

const step = (over: Partial<Released> = {}): Released => ({
  shown: 100,
  signups: 0,
  deliveries: 0,
  ...over,
});

/** Accounts with this many steps left each; `turns` is who was asked, in order. */
function accounts(left: Record<string, number>, result = step()) {
  const turns: string[] = [];
  return {
    turns,
    responsesDue: async () => Object.keys(left),
    releaseResponses: async (id: string) => {
      turns.push(id);
      const n = left[id] ?? 0;
      left[id] = n - 1;
      return n > 0 ? result : null;
    },
  };
}
const noTestimonials = { testimonialsDue: async () => [], releaseTestimonials: async () => 0 };

describe("releaseHidden", () => {
  it("queues nothing when there is nothing to show", async () => {
    const later = vi.fn();
    await releaseHidden({ ...accounts({}), ...noTestimonials, later });
    expect(later).not.toHaveBeenCalled();
  });

  it("gives each account a step in turn, and goes on in another run past the limit", async () => {
    const later = vi.fn();
    const a = accounts({ a: 100, b: 1, c: 100 });
    await releaseHidden({ ...a, ...noTestimonials, later });
    // Whoever is first, the big ones wait for the small one and for each other.
    expect(a.turns.slice(0, 3).sort()).toEqual(["a", "b", "c"]);
    expect(a.turns.filter((x) => x === "b").length).toBeLessThanOrEqual(2);
    expect(Math.abs(count(a.turns, "a") - count(a.turns, "c"))).toBeLessThanOrEqual(1);
    expect(later).toHaveBeenCalledExactlyOnceWith(RELEASE_NOW, 0);
    expect(RELEASE_NOW.emails).toBe(false);
  });

  it("stops by itself once everything fits in a run", async () => {
    const later = vi.fn();
    const a = accounts({ a: RELEASE_STEPS - 1 });
    await releaseHidden({ ...a, ...noTestimonials, later });
    expect(a.turns).toHaveLength(RELEASE_STEPS);
    expect(later).not.toHaveBeenCalled();
  });

  it("starts a webhook send when it made deliveries", async () => {
    const later = vi.fn();
    await releaseHidden({
      ...accounts({ a: 1 }, step({ deliveries: 3 })),
      ...noTestimonials,
      later,
    });
    expect(later).toHaveBeenCalledExactlyOnceWith(WEBHOOKS_SEND, 0);
  });

  it("an account that fails is logged by id and holds up neither the others nor testimonials", async () => {
    const a = accounts({ a: 1, b: 1 });
    const releaseTestimonials = vi.fn(async () => 0);
    const later = vi.fn();
    await releaseHidden({
      responsesDue: a.responsesDue,
      releaseResponses: async (id) => {
        if (id === "a") throw new TypeError("a person's answer");
        return a.releaseResponses(id);
      },
      testimonialsDue: async () => ["ws"],
      releaseTestimonials,
      later,
    });
    expect(a.turns).toEqual(["b", "b"]);
    expect(releaseTestimonials).toHaveBeenCalledExactlyOnceWith("ws");
    expect(later).not.toHaveBeenCalled();
    const all = logged.join("\n");
    expect(all).toContain("TypeError");
    expect(all).not.toContain("a person's answer");
  });

  it("fails as a whole, to be tried again, when it can't look", async () => {
    const responsesDue = async () => {
      throw new Error("database down");
    };
    await expect(
      releaseHidden({ ...accounts({}), ...noTestimonials, responsesDue, later: vi.fn() }),
    ).rejects.toThrow("database down");
  });
});

describe("sendHeldEmails", () => {
  /** Accounts with this many people waiting each. */
  function waiting(left: Record<string, number>) {
    const sent: string[] = [];
    return {
      sent,
      emailsDue: async () => Object.keys(left),
      sendHeldEmail: async (id: string) => {
        const n = left[id] ?? 0;
        if (n === 0) return null;
        left[id] = n - 1;
        sent.push(id);
        return `job-${sent.length}`;
      },
    };
  }

  it("queues at most the hour's number, shared among the accounts", async () => {
    const later = vi.fn();
    const w = waiting({ a: 500, b: 500, c: 500 });
    await sendHeldEmails({ ...w, later }, 3);
    expect([...w.sent].sort()).toEqual(["a", "b", "c"]);
    expect(later.mock.calls).toEqual([
      [{ id: "job-1" }, 0],
      [{ id: "job-2" }, 0],
      [{ id: "job-3" }, 0],
    ]);
  });

  it("gives what one account doesn't need to the others", async () => {
    const w = waiting({ a: 1, b: 9 });
    await sendHeldEmails({ ...w, later: vi.fn() }, 5);
    expect(count(w.sent, "a")).toBe(1);
    expect(count(w.sent, "b")).toBe(4);
  });

  it("doesn't look, or send, when switched off", async () => {
    const emailsDue = vi.fn(async () => ["a"]);
    const sendHeldEmail = vi.fn(async () => "job");
    await sendHeldEmails({ emailsDue, sendHeldEmail, later: vi.fn() }, 0);
    expect(emailsDue).not.toHaveBeenCalled();
    expect(sendHeldEmail).not.toHaveBeenCalled();
  });
});

const count = (all: readonly string[], one: string) => all.filter((x) => x === one).length;
