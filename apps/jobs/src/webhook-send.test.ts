import type { FormDefinition } from "@papertwig/core";
import { newWebhookSecret, webhookBody, webhookHeaders } from "@papertwig/core/webhook";
import type {
  ClaimedDelivery,
  DeliveryOutcome,
  DeliveryTarget,
} from "@papertwig/db/webhook-delivery";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveHost, type SendDeps, sendDueWebhooks, sendOnce } from "./webhook-send.ts";

// Phase 5 slice 4: the minute task's sends, with DNS and the receiver faked. Private
// addresses are refused before any request reaches them, redirects are never followed,
// and a failure is retried on the schedule until the last try.

const NOW = new Date("2026-12-14T10:00:00Z");
const SECRET = newWebhookSecret();
const RECEIVER = "https://hooks.example.com/in?token=sekrit";

type Reply = Response | Error;

/** A fetch that answers DNS questions from `dns` and the receiver with `reply`. */
function fakeFetch(dns: Record<string, string[] | "nxdomain">, reply: () => Reply) {
  const calls: Call[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.startsWith("https://cloudflare-dns.com/")) {
      const q = new URL(url).searchParams;
      const answer = dns[q.get("name") ?? ""];
      if (answer === undefined || answer === "nxdomain") return Response.json({ Status: 3 });
      const type = q.get("type") === "A" ? 1 : 28;
      const mine = answer.filter((a) => a.includes(":") === (type === 28));
      return Response.json({
        Status: 0,
        Answer: [{ type: 5, data: "alias.example.net." }, ...mine.map((data) => ({ type, data }))],
      });
    }
    const r = reply();
    if (r instanceof Error) throw r;
    return r;
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

type Call = { url: string; init?: RequestInit | undefined };
const receiverCalls = (calls: Call[]) =>
  calls.filter((c) => !c.url.startsWith("https://cloudflare-dns.com/"));

describe("resolveHost", () => {
  it("returns A and AAAA addresses and ignores CNAME steps", async () => {
    const { fn } = fakeFetch(
      { "a.example": ["93.184.215.14", "2606:2800:21f::1"] },
      () => new Response(),
    );
    expect(await resolveHost(fn, "a.example")).toEqual(["93.184.215.14", "2606:2800:21f::1"]);
  });

  it("is null for a name that does not resolve, or when DNS cannot be reached", async () => {
    const { fn } = fakeFetch({}, () => new Response());
    expect(await resolveHost(fn, "nope.example")).toBeNull();
    const broken = vi.fn(async () => {
      throw new TypeError("network");
    }) as unknown as typeof fetch;
    expect(await resolveHost(broken, "a.example")).toBeNull();
  });
});

describe("sendOnce", () => {
  const target = { url: RECEIVER, secret: SECRET };
  const dns = { "hooks.example.com": ["93.184.215.14"] };

  it("posts the body once, signed, without following redirects", async () => {
    const { fn, calls } = fakeFetch(dns, () => new Response(null, { status: 204 }));
    const result = await sendOnce(fn, target, "d1", '{"a":1}', NOW);
    expect(result).toEqual({ ok: true, statusCode: 204 });
    const [sent] = receiverCalls(calls);
    expect(sent?.url).toBe(RECEIVER);
    expect(sent?.init?.method).toBe("POST");
    expect(sent?.init?.redirect).toBe("manual");
    expect(sent?.init?.body).toBe('{"a":1}');
    const headers = sent?.init?.headers as Record<string, string>;
    expect(headers).toMatchObject(webhookHeaders(SECRET, "d1", NOW, '{"a":1}'));
    expect(headers["content-type"]).toBe("application/json");
  });

  it("counts a redirect as a failure and never calls where it points", async () => {
    const { fn, calls } = fakeFetch(
      dns,
      () => new Response(null, { status: 302, headers: { location: "http://127.0.0.1/admin" } }),
    );
    expect(await sendOnce(fn, target, "d1", "{}", NOW)).toEqual({
      ok: false,
      statusCode: 302,
      error: "redirect",
    });
    expect(receiverCalls(calls).map((c) => c.url)).toEqual([RECEIVER]);
  });

  it("refuses a host that resolves to a private address, without calling it", async () => {
    for (const address of ["127.0.0.1", "10.0.0.5", "169.254.169.254", "::1", "fd00::2"]) {
      const { fn, calls } = fakeFetch(
        { "hooks.example.com": ["93.184.215.14", address] },
        () => new Response(),
      );
      expect(await sendOnce(fn, target, "d1", "{}", NOW)).toEqual({
        ok: false,
        statusCode: null,
        error: "blocked_address",
      });
      expect(receiverCalls(calls)).toEqual([]);
    }
  });

  it("refuses a stored address the rules no longer allow, without any request", async () => {
    const { fn, calls } = fakeFetch(dns, () => new Response());
    const result = await sendOnce(
      fn,
      { url: "https://192.168.1.1/x", secret: SECRET },
      "d1",
      "{}",
      NOW,
    );
    expect(result).toEqual({ ok: false, statusCode: null, error: "url" });
    expect(calls).toEqual([]);
  });

  it("looks up no DNS for a public IP address", async () => {
    const { fn, calls } = fakeFetch({}, () => new Response(null, { status: 200 }));
    await sendOnce(fn, { url: "https://8.8.8.8/x", secret: SECRET }, "d1", "{}", NOW);
    expect(calls.map((c) => c.url)).toEqual(["https://8.8.8.8/x"]);
  });

  it.each([
    ["a 500", () => new Response(null, { status: 500 }), { statusCode: 500, error: "http" }],
    ["a 410", () => new Response(null, { status: 410 }), { statusCode: 410, error: "http" }],
    [
      "a timeout",
      () => new DOMException("slow", "TimeoutError"),
      { statusCode: null, error: "timeout" },
    ],
    ["a network error", () => new TypeError("reset"), { statusCode: null, error: "network" }],
  ] as const)("reports %s", async (_name, reply, expected) => {
    const { fn } = fakeFetch(dns, reply);
    expect(await sendOnce(fn, target, "d1", "{}", NOW)).toEqual({ ok: false, ...expected });
  });

  it("is a dns failure when the host does not resolve", async () => {
    const { fn } = fakeFetch({}, () => new Response());
    expect(await sendOnce(fn, target, "d1", "{}", NOW)).toEqual({
      ok: false,
      statusCode: null,
      error: "dns",
    });
  });
});

describe("sendDueWebhooks", () => {
  afterEach(() => vi.restoreAllMocks());

  const definition = {
    layout: "single",
    questions: [{ id: "q", type: "short_text", label: "Name", required: false }],
  } as FormDefinition;
  const send: DeliveryTarget = {
    kind: "send",
    url: RECEIVER,
    secret: SECRET,
    body: webhookBody({
      id: "r1",
      createdAt: NOW,
      formId: "f1",
      formName: "Apply",
      definition,
      answers: { q: "Ann" },
      hidden: {},
      files: [],
    }),
  };
  const claimed = (attempts: number, id = "d1"): ClaimedDelivery => ({
    id,
    workspaceId: "w1",
    endpointId: "e1",
    event: "form.response.created",
    submissionId: "r1",
    submissionCreatedAt: NOW,
    subjectId: null,
    subjectAt: null,
    detail: null,
    attempts,
  });

  function run(
    deliveries: ClaimedDelivery[],
    target: (d: ClaimedDelivery) => Promise<DeliveryTarget>,
    reply: () => Reply,
    over: Partial<SendDeps> = {},
  ) {
    const finished: [string, DeliveryOutcome][] = [];
    const { fn, calls } = fakeFetch({ "hooks.example.com": ["93.184.215.14"] }, reply);
    const deps: SendDeps = {
      claim: async () => deliveries,
      read: target,
      finish: async (d, outcome) => {
        finished.push([d.id, outcome]);
      },
      planAllows: async () => true,
      fetch: fn,
      now: () => NOW,
      ...over,
    };
    return { deps, finished, calls };
  }

  it("marks a 2xx delivered, with the response in the body", async () => {
    const { deps, finished, calls } = run(
      [claimed(1)],
      async () => send,
      () => new Response(null, { status: 200 }),
    );
    expect(await sendDueWebhooks(deps)).toEqual({ claimed: 1, retryAt: [] });
    expect(finished).toEqual([["d1", { status: "delivered", statusCode: 200 }]]);
    const body = JSON.parse(String(receiverCalls(calls)[0]?.init?.body));
    expect(body.data.response.answers[0]).toMatchObject({ id: "q", value: "Ann" });
  });

  it("retries a failure a minute later, and gives up after the sixth try", async () => {
    const fail = () => new Response(null, { status: 503 });
    const first = run([claimed(1)], async () => send, fail);
    // The caller is told when to wake up for the retry.
    expect(await sendDueWebhooks(first.deps)).toEqual({
      claimed: 1,
      retryAt: [new Date(NOW.getTime() + 60_000)],
    });
    expect(first.finished).toEqual([
      [
        "d1",
        {
          status: "retry",
          nextAttemptAt: new Date(NOW.getTime() + 60_000),
          statusCode: 503,
          error: "http",
        },
      ],
    ]);
    const last = run([claimed(6)], async () => send, fail);
    expect((await sendDueWebhooks(last.deps)).retryAt).toEqual([]);
    expect(last.finished).toEqual([["d1", { status: "failed", statusCode: 503, error: "http" }]]);
  });

  it("sends nothing for a plan without webhooks, an endpoint turned off or a deleted response", async () => {
    const never = () => {
      throw new Error("no request expected");
    };
    const plan = run([claimed(1)], async () => send, never, { planAllows: async () => false });
    await sendDueWebhooks(plan.deps);
    expect(plan.finished).toEqual([["d1", { status: "skipped", statusCode: null, error: "plan" }]]);

    const off = run([claimed(1)], async () => ({ kind: "inactive" }), never);
    await sendDueWebhooks(off.deps);
    expect(off.finished).toEqual([
      ["d1", { status: "skipped", statusCode: null, error: "inactive" }],
    ]);

    const gone = run([claimed(1)], async () => ({ kind: "gone" }), never);
    await sendDueWebhooks(gone.deps);
    expect(gone.finished).toEqual([["d1", { status: "gone", statusCode: null, error: null }]]);

    const deleted = run([claimed(1)], async () => ({ kind: "endpoint_gone" }), never);
    await sendDueWebhooks(deleted.deps);
    expect(deleted.finished).toEqual([]);
    for (const r of [plan, off, gone, deleted]) expect(r.calls).toEqual([]);
  });

  it("retries when the delivery cannot be read, and one failure never stops the others", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { deps, finished } = run(
      [claimed(1, "bad"), claimed(1, "good")],
      async (d) => {
        if (d.id === "bad") throw new Error("unseal failed");
        return send;
      },
      () => new Response(null, { status: 200 }),
    );
    await sendDueWebhooks(deps);
    expect(finished.map(([id, o]) => [id, o.status])).toEqual([
      ["bad", "retry"],
      ["good", "delivered"],
    ]);
  });

  it("never logs the URL, its token or the body", async () => {
    const lines: string[] = [];
    vi.spyOn(console, "log").mockImplementation((line: string) => lines.push(line));
    const { deps } = run(
      [claimed(1)],
      async () => send,
      () => new Response(null, { status: 200 }),
    );
    await sendDueWebhooks(deps);
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(line).not.toContain("hooks.example.com");
      expect(line).not.toContain("sekrit");
      expect(line).not.toContain("Ann");
    }
  });
});
