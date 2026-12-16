import { endpointProblem, NEEDED_BILLING_EVENTS } from "@papertwig/core/billing";
import { log } from "@papertwig/platform/log";
import { resync, type SyncDeps } from "./webhook.ts";

// The failure watch (Phase 6 slice 5; ARCHITECTURE.md, Billing). Dodo retries a failing
// webhook 8 times over about 38 hours and then stops, and tells nobody; a disabled endpoint
// just goes quiet. So the jobs Worker compares our subscriptions with Dodo's a few at a time,
// fixes what differs (the webhook's own lock-read-save, so nothing new can go wrong) and
// emails the owner what it found. Once an hour it also checks the endpoint itself.

/** Per run (every 10 minutes): each subscription costs one or two of Dodo's requests. */
export const CHECK_SUBSCRIPTIONS = 5;
/** Customers whose checkout's webhook may never have come, per run (two requests each). */
export const CHECK_CUSTOMERS = 2;

export type AlertKind = "missed_events" | "endpoint" | "check_failed";
export type Alert = { kind: AlertKind; subject: string; lines: string[] };

export type CheckDeps = SyncDeps & {
  now: () => Date;
  /** Our webhook's address, as set on the endpoint in Dodo's dashboard. */
  webhookUrl: string;
  /** Once an hour, not every run. */
  checkEndpoint: boolean;
  subscriptionsToCheck(now: Date, limit: number): Promise<string[]>;
  customersToCheck(now: Date, limit: number): Promise<string[]>;
  markChecked(target: { subscriptionId: string } | { customerId: string }, at: Date): Promise<void>;
  /** Emails the owner; at most one of each kind a day (the sender's idempotency key). */
  alert(alert: Alert): Promise<void>;
};

export type CheckReport = {
  checked: number;
  /** Subscriptions our row had wrong, now fixed. */
  fixed: string[];
  /** Subscriptions of a checkout we had never saved, now saved. */
  found: string[];
  /** Reads that failed (logged by the adapter). */
  unread: number;
  alerts: AlertKind[];
};

export async function checkBilling(deps: CheckDeps): Promise<CheckReport> {
  const now = deps.now();
  const report: CheckReport = { checked: 0, fixed: [], found: [], unread: 0, alerts: [] };
  let reads = 0;

  for (const subscriptionId of await deps.subscriptionsToCheck(now, CHECK_SUBSCRIPTIONS)) {
    reads++;
    report.checked++;
    const outcome = await resync(deps, subscriptionId);
    if (outcome === "unread") report.unread++;
    if (outcome === "saved") report.fixed.push(subscriptionId);
    // Marked even when unread, so one that never reads can't keep the others waiting.
    await deps.markChecked({ subscriptionId }, now);
  }

  for (const customerId of await deps.customersToCheck(now, CHECK_CUSTOMERS)) {
    reads++;
    report.checked++;
    await deps.markChecked({ customerId }, now);
    const listed = await deps.provider.subscriptionsOf(customerId);
    if (!listed.ok) {
      report.unread++;
      continue;
    }
    // The newest is the checkout's; an older ended one never replaces a live one anyway.
    const newest = listed.subscriptionIds[0];
    if (!newest) continue; // a checkout left unpaid: nothing to save
    const outcome = await resync(deps, newest);
    if (outcome === "unread") report.unread++;
    if (outcome === "saved") report.found.push(newest);
  }

  if (deps.checkEndpoint) {
    reads++;
    const read = await deps.provider.webhookEndpoint(deps.webhookUrl);
    if (!read.ok) report.unread++;
    else {
      const problem = endpointProblem(read.endpoint);
      if (problem) await send(deps, report, endpointAlert(problem, deps.webhookUrl));
    }
  }

  if (report.fixed.length > 0 || report.found.length > 0) {
    await send(deps, report, missedAlert(report));
  }
  // Every read failing is Dodo down or the key refused; one failing among many is logged.
  if (reads > 0 && report.unread === reads) await send(deps, report, failedAlert());

  log[report.alerts.length > 0 ? "warn" : "info"]("billing.check", {
    checked: report.checked,
    fixed: report.fixed.length,
    found: report.found.length,
    unread: report.unread,
    alerts: report.alerts.join(",") || undefined,
  });
  return report;
}

async function send(deps: CheckDeps, report: CheckReport, alert: Alert): Promise<void> {
  report.alerts.push(alert.kind);
  try {
    await deps.alert(alert);
  } catch (err) {
    log.error("billing.alert", {
      kind: alert.kind,
      error: err instanceof Error ? err.name : "unknown",
    });
  }
}

const DASHBOARD = "Dodo's dashboard, Developer → Webhooks";

function missedAlert(report: CheckReport): Alert {
  const count = report.fixed.length + report.found.length;
  return {
    kind: "missed_events",
    subject: `Billing check fixed ${count} subscription${count === 1 ? "" : "s"}`,
    lines: [
      "The regular check found subscriptions our database had wrong, and saved Dodo's state.",
      ...(report.fixed.length > 0 ? [`Out of date: ${report.fixed.join(", ")}`] : []),
      ...(report.found.length > 0
        ? [`Never saved after checkout: ${report.found.join(", ")}`]
        : []),
      `Their webhook events most likely failed or never came. Look at the endpoint's deliveries in ${DASHBOARD}. One now and then can be an event the check beat by a few seconds; several mean the webhook is failing.`,
    ],
  };
}

function endpointAlert(
  problem: NonNullable<ReturnType<typeof endpointProblem>>,
  url: string,
): Alert {
  const where = `In ${DASHBOARD}:`;
  switch (problem.kind) {
    case "missing":
      return {
        kind: "endpoint",
        subject: "Billing webhook endpoint is missing",
        lines: [
          `Dodo has no webhook endpoint for ${url}, so no plan changes reach Papertwig.`,
          `${where} add it, then set its signing secret as DODO_PAYMENTS_WEBHOOK_KEY on the app Worker.`,
        ],
      };
    case "disabled":
      return {
        kind: "endpoint",
        subject: "Billing webhook endpoint is disabled",
        lines: [
          `Dodo has stopped sending events to ${url}.`,
          `${where} enable it, then replay the failed deliveries.`,
        ],
      };
    case "events":
      return {
        kind: "endpoint",
        subject: "Billing webhook endpoint is missing events",
        lines: [
          `The endpoint for ${url} doesn't send: ${problem.missing.join(", ")}.`,
          `${where} tick them, or send every event. Needed: ${NEEDED_BILLING_EVENTS.join(", ")}.`,
        ],
      };
  }
}

function failedAlert(): Alert {
  return {
    kind: "check_failed",
    subject: "Billing check couldn't read Dodo",
    lines: [
      "Every request the regular check made to Dodo failed this run.",
      "Check Dodo's status, and that the jobs Worker's DODO_PAYMENTS_API_KEY is current and allowed to read subscriptions, payments and webhooks. The Worker's logs (billing.dodo) give each request's status.",
    ],
  };
}
