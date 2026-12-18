import {
  isPublicAddress,
  nextWebhookAttempt,
  WEBHOOK_TIMEOUT_MS,
  webhookBody,
  webhookHeaders,
  webhookUrl,
} from "@papertwig/core/webhook";
import type {
  ClaimedDelivery,
  DeliveryOutcome,
  DeliveryTarget,
} from "@papertwig/db/webhook-delivery";
import { log } from "@papertwig/platform/log";
import { z } from "zod";

// The jobs Worker's webhook sends (Phase 5 slice 4; ARCHITECTURE.md, Outgoing webhooks).
// Claimed deliveries are read one by one (one database connection), sent together, then
// recorded one by one. Before each send the host is resolved over DNS over HTTPS and every
// address must be public; the request does not follow redirects and gives up after 10 s.
// A name could still change what it points at between the check and the send (DNS
// rebinding); requests leave from Cloudflare's network, not ours (DECISIONS 2026-12-14).

export type SendDeps = {
  claim: () => Promise<ClaimedDelivery[]>;
  read: (d: ClaimedDelivery) => Promise<DeliveryTarget>;
  finish: (d: ClaimedDelivery, outcome: DeliveryOutcome) => Promise<void>;
  /** False when the workspace's plan has no webhooks (any more). */
  planAllows: (workspaceId: string) => Promise<boolean>;
  fetch: typeof fetch;
  now: () => Date;
};

const DOH = "https://cloudflare-dns.com/dns-query";

const DnsAnswer = z.object({
  Status: z.number(),
  Answer: z.array(z.object({ type: z.number(), data: z.string() })).optional(),
});

/** The host's A and AAAA addresses, or null when it does not resolve. */
export async function resolveHost(fetchFn: typeof fetch, host: string): Promise<string[] | null> {
  const ask = async (type: "A" | "AAAA") => {
    const res = await fetchFn(`${DOH}?name=${encodeURIComponent(host)}&type=${type}`, {
      headers: { accept: "application/dns-json" },
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) return null;
    const parsed = DnsAnswer.safeParse(await res.json());
    if (!parsed.success || parsed.data.Status !== 0) return null;
    // CNAME steps come back too; only the addresses count.
    return (parsed.data.Answer ?? [])
      .filter((a) => a.type === 1 || a.type === 28)
      .map((a) => a.data);
  };
  try {
    const [v4, v6] = await Promise.all([ask("A"), ask("AAAA")]);
    const all = [...(v4 ?? []), ...(v6 ?? [])];
    return all.length > 0 ? all : null;
  } catch {
    return null;
  }
}

type TryResult =
  | { ok: true; statusCode: number }
  | { ok: false; statusCode: number | null; error: string };

/** One signed POST of `body`; never throws. */
export async function sendOnce(
  fetchFn: typeof fetch,
  target: { url: string; secret: string },
  id: string,
  body: string,
  sentAt: Date,
): Promise<TryResult> {
  const url = webhookUrl(target.url);
  if (!url) return { ok: false, statusCode: null, error: "url" };
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!/^[\d.]+$/.test(host) && !host.includes(":")) {
    const addresses = await resolveHost(fetchFn, host);
    if (!addresses) return { ok: false, statusCode: null, error: "dns" };
    if (!addresses.every(isPublicAddress)) {
      return { ok: false, statusCode: null, error: "blocked_address" };
    }
  }
  try {
    const res = await fetchFn(url.href, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "user-agent": "Papertwig-Webhooks/1",
        ...webhookHeaders(target.secret, id, sentAt, body),
      },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
    });
    await res.body?.cancel(); // the receiver's reply is never read or kept
    if (res.status >= 200 && res.status < 300) return { ok: true, statusCode: res.status };
    const error = res.status >= 300 && res.status < 400 ? "redirect" : "http";
    return { ok: false, statusCode: res.status, error };
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    const error = name === "TimeoutError" || name === "AbortError" ? "timeout" : "network";
    return { ok: false, statusCode: null, error };
  }
}

function outcomeOf(d: ClaimedDelivery, result: TryResult, now: Date): DeliveryOutcome {
  if (result.ok) return { status: "delivered", statusCode: result.statusCode };
  const next = nextWebhookAttempt(d.attempts, now); // null after the last of the tries
  return next
    ? { status: "retry", nextAttemptAt: next, statusCode: result.statusCode, error: result.error }
    : { status: "failed", statusCode: result.statusCode, error: result.error };
}

/**
 * Sends the due deliveries; returns how many were claimed, and when each one that failed
 * is to be tried again (so the caller can wake up then).
 */
export async function sendDueWebhooks(
  deps: SendDeps,
): Promise<{ claimed: number; retryAt: Date[] }> {
  const claimed = await deps.claim();
  const plans: { d: ClaimedDelivery; outcome?: DeliveryOutcome; send?: Promise<TryResult> }[] = [];
  for (const d of claimed) {
    if (!(await deps.planAllows(d.workspaceId))) {
      plans.push({ d, outcome: { status: "skipped", statusCode: null, error: "plan" } });
      continue;
    }
    let target: DeliveryTarget;
    try {
      target = await deps.read(d);
    } catch (err) {
      // A bad sealed secret or a database hiccup: try again later, like a failed send.
      log.error("webhook.read", {
        deliveryId: d.id,
        error: err instanceof Error ? err.name : "unknown",
      });
      plans.push({
        d,
        outcome: outcomeOf(d, { ok: false, statusCode: null, error: "network" }, deps.now()),
      });
      continue;
    }
    if (target.kind === "endpoint_gone") continue; // its deliveries went with it
    if (target.kind === "inactive") {
      plans.push({ d, outcome: { status: "skipped", statusCode: null, error: "inactive" } });
    } else if (target.kind === "response_gone") {
      plans.push({ d, outcome: { status: "gone", statusCode: null, error: null } });
    } else {
      plans.push({
        d,
        send: sendOnce(deps.fetch, target, d.id, webhookBody(target.response), deps.now()),
      });
    }
  }
  const results = await Promise.all(plans.map((p) => p.send));
  const retryAt: Date[] = [];
  for (const [i, p] of plans.entries()) {
    const result = results[i];
    const outcome = p.outcome ?? (result ? outcomeOf(p.d, result, deps.now()) : undefined);
    if (!outcome) continue;
    // Never the URL (it may hold a token), the body or the receiver's reply.
    log.info("webhook.send", {
      deliveryId: p.d.id,
      attempt: p.d.attempts,
      result: outcome.status,
      statusCode: outcome.statusCode ?? undefined,
      error: "error" in outcome ? (outcome.error ?? undefined) : undefined,
    });
    await deps.finish(p.d, outcome);
    if (outcome.status === "retry") retryAt.push(outcome.nextAttemptAt);
  }
  return { claimed: claimed.length, retryAt };
}
