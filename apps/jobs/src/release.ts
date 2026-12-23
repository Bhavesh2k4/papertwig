import { RELEASE_NOW } from "@papertwig/core";
import type { Released } from "@papertwig/db/release";
import { log } from "@papertwig/platform/log";
import { type Later, WEBHOOKS_SEND } from "./handlers.ts";

// Shows what a plan's limits held back and now has room for (Phase 9 slice 5; ARCHITECTURE.md,
// "What a limit held back"): started by a queue message, every hour and as soon as a plan
// changes. The database's part is in packages/db (release.ts, testimonial-release.ts,
// held-email.ts); it is passed in, so this is tested without one.

/**
 * Transactions of up to 100 responses in one run, for all accounts together; the rest go on
 * in the next message, about 5 seconds later. Measured locally (2026-12-24): 1.5 ms of CPU
 * for each, 7 ms when they are waitlist signups. So a run of plain ones fits the Workers Free
 * plan's 10 ms; hundreds of hidden signups at once need Workers Paid (before launch).
 */
export const RELEASE_STEPS = 3;

/**
 * One step for each account in turn, from a random one, until none has more to do or `most`
 * steps did something: then true, as some may be left. An account whose step fails is
 * logged and sits this run out, so it never holds up the others.
 */
async function takeTurns(
  what: string,
  accounts: readonly string[],
  most: number,
  step: (account: string) => Promise<boolean>,
): Promise<boolean> {
  const from = Math.floor(Math.random() * accounts.length);
  let turn = [...accounts.slice(from), ...accounts.slice(0, from)];
  let done = 0;
  while (turn.length > 0) {
    const again: string[] = [];
    for (const account of turn) {
      if (done >= most) return true;
      try {
        if (!(await step(account))) continue;
        done += 1;
        again.push(account);
      } catch (err) {
        log.error("limits.release", {
          what,
          account,
          error: err instanceof Error ? err.name : "unknown",
        });
      }
    }
    turn = again;
  }
  return false;
}

export type ReleaseDeps = {
  /** Accounts with hidden responses that fit now, and one step for one (db release.ts). */
  responsesDue: () => Promise<string[]>;
  releaseResponses: (account: string) => Promise<Released | null>;
  /** The same for testimonials: all of an account's at once (db testimonial-release.ts). */
  testimonialsDue: () => Promise<string[]>;
  releaseTestimonials: (account: string) => Promise<number>;
  later: Later;
};

/** Shows hidden responses and testimonials; queues another run when some are left. */
export async function releaseHidden(deps: ReleaseDeps): Promise<void> {
  const total = { responses: 0, signups: 0, deliveries: 0, testimonials: 0 };
  const more = await takeTurns(
    "responses",
    await deps.responsesDue(),
    RELEASE_STEPS,
    async (account) => {
      const step = await deps.releaseResponses(account);
      if (!step) return false;
      total.responses += step.shown;
      total.signups += step.signups;
      total.deliveries += step.deliveries;
      return true;
    },
  );
  const left = await takeTurns(
    "testimonials",
    await deps.testimonialsDue(),
    RELEASE_STEPS,
    async (account) => {
      const shown = await deps.releaseTestimonials(account);
      total.testimonials += shown;
      return shown > 0;
    },
  );
  if (total.deliveries > 0) deps.later(WEBHOOKS_SEND, 0);
  if (more || left) deps.later(RELEASE_NOW, 0);
  log.info("limits.release", { ...total, more: more || left });
}

export type HeldEmailDeps = {
  /** Accounts with an unlocked signup not emailed yet, and one email for one (db held-email.ts). */
  emailsDue: () => Promise<string[]>;
  sendHeldEmail: (account: string) => Promise<string | null>;
  later: Later;
};

/** Queues up to `most` of the unlocked signups' confirmation emails, shared among the accounts. */
export async function sendHeldEmails(deps: HeldEmailDeps, most: number): Promise<void> {
  let queued = 0;
  if (most > 0) {
    await takeTurns("emails", await deps.emailsDue(), most, async (account) => {
      const id = await deps.sendHeldEmail(account);
      if (!id) return false;
      deps.later({ id }, 0);
      queued += 1;
      return true;
    });
  }
  log.info("limits.held_emails", { queued });
}
