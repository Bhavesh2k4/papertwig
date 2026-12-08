import { PermanentError } from "@papertwig/core";
import type { OutboxJob, Tx } from "@papertwig/db/outbox";
import type { SendResult } from "@papertwig/email";
import type { SnapshotStore } from "@papertwig/platform/snapshots";
import { afterEach, describe, expect, it, vi } from "vitest";
import { consume, type QueueMessage } from "./consume.ts";
import { createHandlers } from "./handlers.ts";

const job = (data: unknown): OutboxJob => ({
  id: "0190a000-0000-7000-8000-000000000001",
  workspaceId: null,
  topic: "auth.magic_link",
  attempts: 1,
  data,
});
// Handlers that do not read the database ignore the transaction; snapshot tests pass a
// stand-in that their fake readLive checks it receives.
const tx = { stand: "in" } as unknown as Tx;
const noKv: SnapshotStore = {
  get: async () => null,
  put: async () => {},
  delete: async () => {},
};
const deps = { kv: noKv, readLive: async () => null };

const link = { email: "person@example.test", url: "https://app.example/verify?token=t0k3n" };

describe("auth.magic_link handler", () => {
  afterEach(() => vi.restoreAllMocks());

  function handlerWith(result: SendResult) {
    const send = vi.fn(async () => result);
    const handlers = createHandlers({ send, from: "Papertwig <from@example.test>", ...deps });
    const handle = (j: OutboxJob) => handlers["auth.magic_link"](j, tx);
    return { send, handle };
  }

  it("sends the link to the address, keyed by the job id", async () => {
    const { send, handle } = handlerWith({ ok: true });
    await handle(job(link));
    expect(send).toHaveBeenCalledOnce();
    const [message, key] = send.mock.calls[0] as unknown as [Record<string, string>, string];
    expect(message.to).toBe(link.email);
    expect(message.from).toBe("Papertwig <from@example.test>");
    expect(message.text).toContain(link.url);
    expect(key).toBe("magic-link/0190a000-0000-7000-8000-000000000001");
  });

  it("refuses a malformed payload without sending", async () => {
    const { send, handle } = handlerWith({ ok: true });
    await expect(handle(job({ email: "nope" }))).rejects.toBeInstanceOf(PermanentError);
    expect(send).not.toHaveBeenCalled();
  });

  it("stops on a permanent failure and retries a temporary one", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const permanent = handlerWith({
      ok: false,
      permanent: true,
      code: "validation_error",
      status: 422,
    });
    await expect(permanent.handle(job(link))).rejects.toBeInstanceOf(PermanentError);
    const temporary = handlerWith({ ok: false, permanent: false, code: "rate_limit", status: 429 });
    const err = await temporary.handle(job(link)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(PermanentError);
    // The log carries codes only, never the address or the link.
    const logged = warn.mock.calls.flat().join("\n");
    expect(logged).toContain("validation_error");
    expect(logged).not.toContain(link.email);
    expect(logged).not.toContain("t0k3n");
  });
});

describe("snapshot handlers", () => {
  const formId = "0190a000-0000-7000-8000-0000000000f1";
  const versionId = "0190a000-0000-7000-8000-0000000000a1";
  const ws = "ws-1";

  function setup(live: { versionId: string; schema: unknown } | null) {
    const data = new Map<string, string>();
    const kv: SnapshotStore = {
      get: async (k) => data.get(k) ?? null,
      put: async (k, v) => {
        data.set(k, v);
      },
      delete: async (k) => {
        data.delete(k);
      },
    };
    const reads: unknown[][] = [];
    const handlers = createHandlers({
      send: vi.fn(),
      from: "x",
      kv,
      readLive: async (...args) => {
        reads.push(args);
        return live;
      },
    });
    const at = (topic: OutboxJob["topic"], payload: unknown, workspaceId: string | null = ws) =>
      handlers[topic]({ ...job(payload), topic, workspaceId }, tx);
    return { data, reads, at };
  }

  it("form.snapshot copies the live version, keyed by version, inside the job's transaction", async () => {
    const def = { layout: "single", questions: [] };
    const { data, reads, at } = setup({ versionId, schema: def });
    await at("form.snapshot", { formId });
    await at("form.snapshot", { formId }); // repeated: same result
    expect(reads).toEqual([
      [tx, ws, formId],
      [tx, ws, formId],
    ]);
    expect([...data]).toEqual([[`form-version/${versionId}`, JSON.stringify(def)]]);
  });

  it("form.snapshot writes nothing for a form that is gone", async () => {
    const { data, at } = setup(null);
    await at("form.snapshot", { formId });
    expect(data.size).toBe(0);
  });

  it("snapshot.delete removes every listed version, and a repeat is harmless", async () => {
    const { data, at } = setup(null);
    data.set(`form-version/${versionId}`, "{}");
    data.set("form-version/other", "{}");
    await at("snapshot.delete", { versionIds: [versionId] });
    await at("snapshot.delete", { versionIds: [versionId] });
    expect([...data.keys()]).toEqual(["form-version/other"]);
  });

  it("refuses malformed payloads and a snapshot job with no workspace", async () => {
    const { at } = setup(null);
    await expect(at("form.snapshot", { formId: "nope" })).rejects.toBeInstanceOf(PermanentError);
    await expect(at("form.snapshot", { formId }, null)).rejects.toBeInstanceOf(PermanentError);
    await expect(at("snapshot.delete", { versionIds: ["x"] })).rejects.toBeInstanceOf(
      PermanentError,
    );
  });
});

describe("consume", () => {
  afterEach(() => vi.restoreAllMocks());

  function message(body: unknown) {
    const state = { acked: false, retried: false };
    const msg: QueueMessage = {
      id: "m",
      attempts: 1,
      body,
      ack: () => {
        state.acked = true;
      },
      retry: () => {
        state.retried = true;
      },
    };
    return { msg, state };
  }

  it("acks processed messages and retries failed ones, independently", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const ok = message("ok");
    const bad = message("bad");
    const ok2 = message("ok");
    await consume([ok.msg, bad.msg, ok2.msg], async (body) => {
      if (body === "bad") throw new Error("boom");
      return "done";
    });
    expect(ok.state).toEqual({ acked: true, retried: false });
    expect(bad.state).toEqual({ acked: false, retried: true });
    expect(ok2.state).toEqual({ acked: true, retried: false });
  });
});
