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
  projectName: "Acme",
  kind: "form",
  status: "accepted",
  answers: { mail: " Ada@Example.com " },
  schema: definition({
    notify: true,
    thankYou: { on: true, body: [[{ text: "Thanks, {{q:mail}}!" }]] },
  }),
  ...over,
});

function setup({
  found = response(),
  planKey = "starter",
  ...over
}: Partial<ResponseEmailDeps> & { found?: ResponseForEmail | null; planKey?: PlanKey } = {}) {
  const send = vi.fn(
    async (
      _m: { from: string; to: string; replyTo?: string; subject: string },
      _k: string,
    ): Promise<SendResult> => ({ ok: true }),
  );
  const reads: unknown[][] = [];
  const deps: ResponseEmailDeps = {
    send,
    from: "P <f@x.test>",
    appUrl: "https://app.example",
    owners: async () => [
      { userId: "u1", email: "owner@example.test" },
      { userId: "u2", email: "other@example.test" },
    ],
    replyAddress: async (_tx, _ws, userId) => `${userId ?? "owner"}@example.test`,
    plan: async () => planKey,
    readResponse: async (...args) => {
      reads.push(args.slice(1));
      return found;
    },
    acceptedBetween: async () => 0,
    addressAnsweredBetween: async () => false,
    ...over,
  };
  return { handlers: responseEmailHandlers(deps), send, reads };
}

describe("response.notify handler (slice 4b)", () => {
  it("emails each owner a link, keyed by job and owner", async () => {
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
  });

  it("sends nothing on Free, when gone, not accepted or switched off", async () => {
    for (const t of [
      setup({ planKey: "free" }), // a paid feature (owner, 2026-12-24)
      setup({ found: null }),
      setup({ found: response({ status: "spam" }) }),
      setup({ found: response({ schema: definition({}) }) }),
    ]) {
      await t.handlers["response.notify"](job("response.notify"), tx);
      expect(t.send).not.toHaveBeenCalled();
    }
  });

  it("stops past the hourly cap", async () => {
    const capped = setup({ acceptedBetween: async () => RESPONSE_EMAILS_PER_HOUR });
    await capped.handlers["response.notify"](job("response.notify"), tx);
    expect(capped.send).not.toHaveBeenCalled();

    const under = setup({ acceptedBetween: async () => RESPONSE_EMAILS_PER_HOUR - 1 });
    await under.handlers["response.notify"](job("response.notify"), tx);
    expect(under.send).toHaveBeenCalledTimes(2);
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
        from: "Acme via Papertwig <f@x.test>",
        to: "Ada@Example.com",
        replyTo: "owner@example.test",
        subject: "Thanks for your response to Survey",
        text: expect.stringContaining("Thanks, Ada@Example.\u200bcom!"),
      }),
      "response-thanks/0190a000-0000-7000-8000-000000000001",
    );
  });

  it("uses the sender and the person for replies that the owner chose", async () => {
    const thankYou = { on: true as const, sender: "Acme Support", replyTo: "u9" };
    const t = setup({ found: response({ schema: definition({ thankYou }) }) });
    await t.handlers["response.thank_you"](job("response.thank_you"), tx);
    expect(t.send.mock.calls[0]?.[0]).toMatchObject({
      from: "Acme Support via Papertwig <f@x.test>",
      replyTo: "u9@example.test",
    });
  });

  it("sends nothing to a throwaway address", async () => {
    const t = setup({ found: response({ answers: { mail: "x@mailinator.com" } }) });
    await t.handlers["response.thank_you"](job("response.thank_you"), tx);
    expect(t.send).not.toHaveBeenCalled();
  });

  it("sends one a day to the same address", async () => {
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
  });

  it("skips waitlists, Free, and no or a bad address", async () => {
    for (const t of [
      setup({ found: response({ kind: "waitlist" }) }),
      setup({ planKey: "free" }),
      setup({ found: response({ answers: {} }) }),
      setup({ found: response({ answers: { mail: "not an address" } }) }),
      setup({ found: response({ schema: definition({ thankYou: { message: "Hi" } }) }) }),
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
