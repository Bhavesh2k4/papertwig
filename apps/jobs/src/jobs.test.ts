import { PermanentError } from "@papertwig/core";
import type { OutboxJob } from "@papertwig/db/outbox";
import type { SendResult } from "@papertwig/email";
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
const link = { email: "person@example.test", url: "https://app.example/verify?token=t0k3n" };

describe("auth.magic_link handler", () => {
  afterEach(() => vi.restoreAllMocks());

  function handlerWith(result: SendResult) {
    const send = vi.fn(async () => result);
    const handlers = createHandlers({ send, from: "Papertwig <from@example.test>" });
    return { send, handle: handlers["auth.magic_link"] };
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
