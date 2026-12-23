import { type FormDefinition, PermanentError, RESPONSE_EMAILS_PER_HOUR } from "@papertwig/core";
import type { PlanKey } from "@papertwig/core/plans";
import type { OutboxJob, Tx } from "@papertwig/db/outbox";
import type { ResponseForEmail } from "@papertwig/db/response-email";
import type { SendResult } from "@papertwig/email";
import { describe, expect, it, vi } from "vitest";
import { type ResponseEmailDeps, responseEmailHandlers } from "./response-emails.ts";

const tx = { stand: "in" } as unknown as Tx;
const at = "2026-12-17T10:00:00.000Z";
const payload = { submissionId: "0190a000-0000-7000-8000-0000000000aa", createdAt: at };
const job = (
  topic: "response.notify" | "response.thank_you",
  data: unknown = payload,
  workspaceId: string | null = "ws_1",
): OutboxJob => ({
  id: "0190a000-0000-7000-8000-000000000001",
  workspaceId,
  topic,
  attempts: 1,
  data,
});

const definition = (settings: FormDefinition["settings"]): FormDefinition => ({
  layout: "single",
  questions: [{ id: "mail", type: "email", label: "Email", required: false }],
  settings,
});
const response = (over: Partial<ResponseForEmail> = {}): ResponseForEmail => ({
  formId: "form_1",
  formName: "Survey",
  kind: "form",
  status: "accepted",
  answers: { mail: " Ada@Example.com " },
  schema: definition({ notify: true, thankYou: { on: true, message: "Thanks!" } }),
  ...over,
});

function setup({
  found = response(),
  planKey = "starter",
  ...over
}: Partial<ResponseEmailDeps> & { found?: ResponseForEmail | null; planKey?: PlanKey } = {}) {
  const send = vi.fn(
    async (_m: { to: string; subject: string }, _k: string): Promise<SendResult> => ({ ok: true }),
  );
  const takeEmail = vi.fn(async () => true);
  const reads: unknown[][] = [];
  const deps: ResponseEmailDeps = {
    send,
    from: "P <f@x.test>",
    appUrl: "https://app.example",
    owners: async () => [
      { userId: "u1", email: "owner@example.test" },
      { userId: "u2", email: "other@example.test" },
    ],
    plan: async () => planKey,
    takeEmail,
    readResponse: async (...args) => {
      reads.push(args.slice(1));
      return found;
    },
    acceptedBetween: async () => 0,
    addressAnsweredBetween: async () => false,
    ...over,
  };
  return { handlers: responseEmailHandlers(deps), send, takeEmail, reads };
}

describe("response.notify handler (slice 4b)", () => {
  it("emails each owner a link, one email of the month each, keyed by job and owner", async () => {
    const t = setup();
    await t.handlers["response.notify"](job("response.notify"), tx);
    expect(t.reads).toEqual([
      ["ws_1", { submissionId: payload.submissionId, createdAt: new Date(at) }],
    ]);
    expect(t.send).toHaveBeenCalledTimes(2);
    expect(t.send).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        to: "other@example.test",
        subject: "New response to Survey",
        text: expect.stringContaining("https://app.example/dashboard/forms/form_1/responses"),
      }),
      "response-notify/0190a000-0000-7000-8000-000000000001/u2",
    );
    expect(t.takeEmail).toHaveBeenCalledTimes(2);
  });

  it("emails on Free too, from the month's emails (owner, 2026-12-23)", async () => {
    const t = setup({ planKey: "free" });
    await t.handlers["response.notify"](job("response.notify"), tx);
    expect(t.send).toHaveBeenCalledTimes(2);
    expect(t.takeEmail).toHaveBeenCalledTimes(2);
  });

  it("sends nothing when gone, not accepted or switched off", async () => {
    for (const t of [
      setup({ found: null }),
      setup({ found: response({ status: "spam" }) }),
      setup({ found: response({ schema: definition({}) }) }),
    ]) {
      await t.handlers["response.notify"](job("response.notify"), tx);
      expect(t.send).not.toHaveBeenCalled();
      expect(t.takeEmail).not.toHaveBeenCalled();
    }
  });

  it("stops past the hourly cap and when the month's emails run out", async () => {
    const capped = setup({ acceptedBetween: async () => RESPONSE_EMAILS_PER_HOUR });
    await capped.handlers["response.notify"](job("response.notify"), tx);
    expect(capped.send).not.toHaveBeenCalled();

    const under = setup({ acceptedBetween: async () => RESPONSE_EMAILS_PER_HOUR - 1 });
    await under.handlers["response.notify"](job("response.notify"), tx);
    expect(under.send).toHaveBeenCalledTimes(2);

    const once = vi.fn(async () => once.mock.calls.length === 1);
    const short = setup({ takeEmail: once });
    await short.handlers["response.notify"](job("response.notify"), tx);
    expect(short.send).toHaveBeenCalledTimes(1);
  });

  it("refuses a bad payload or a row without a workspace", async () => {
    const t = setup();
    await expect(
      t.handlers["response.notify"](job("response.notify", { submissionId: "x" }), tx),
    ).rejects.toBeInstanceOf(PermanentError);
    await expect(
      t.handlers["response.notify"](job("response.notify", payload, null), tx),
    ).rejects.toBeInstanceOf(PermanentError);
  });
});

describe("response.thank_you handler (slice 4b)", () => {
  it("sends the owner's message to the Email answer, trimmed, keyed by job", async () => {
    const t = setup();
    await t.handlers["response.thank_you"](job("response.thank_you"), tx);
    expect(t.send).toHaveBeenCalledOnce();
    expect(t.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "Ada@Example.com",
        subject: "Thanks for your response to Survey",
        text: expect.stringContaining("Thanks!"),
      }),
      "response-thanks/0190a000-0000-7000-8000-000000000001",
    );
    expect(t.takeEmail).toHaveBeenCalledOnce();
  });

  it("checks the same address that day, before taking an email", async () => {
    const asked = vi.fn(async () => true);
    const t = setup({ addressAnsweredBetween: asked });
    await t.handlers["response.thank_you"](job("response.thank_you"), tx);
    expect(asked).toHaveBeenCalledWith(tx, "ws_1", {
      formId: "form_1",
      questionId: "mail",
      address: "Ada@Example.com",
      exceptId: payload.submissionId,
      since: new Date("2026-12-16T10:00:00.000Z"),
      before: new Date(at),
    });
    expect(t.send).not.toHaveBeenCalled();
    expect(t.takeEmail).not.toHaveBeenCalled();
  });

  it("skips waitlists, Free, no or a bad address, and an empty allowance", async () => {
    for (const t of [
      setup({ found: response({ kind: "waitlist" }) }),
      setup({ planKey: "free" }),
      setup({ found: response({ answers: {} }) }),
      setup({ found: response({ answers: { mail: "not an address" } }) }),
      setup({ found: response({ schema: definition({ thankYou: { message: "Hi" } }) }) }),
      setup({ takeEmail: vi.fn(async () => false) }),
    ]) {
      await t.handlers["response.thank_you"](job("response.thank_you"), tx);
      expect(t.send).not.toHaveBeenCalled();
    }
  });

  it("closes on a refused address and retries a temporary failure", async () => {
    const fail = (permanent: boolean) =>
      setup({
        send: async () => ({ ok: false, code: "x", status: 422, permanent }),
      });
    await expect(
      fail(true).handlers["response.thank_you"](job("response.thank_you"), tx),
    ).rejects.toBeInstanceOf(PermanentError);
    await expect(
      fail(false).handlers["response.thank_you"](job("response.thank_you"), tx),
    ).rejects.toThrow("email send failed");
  });
});
