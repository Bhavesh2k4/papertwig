import { FormDefinition, importSealKey } from "@papertwig/core";
import { CODE_ERRORS } from "@papertwig/core/email-code";
import { AVAILABILITY_MESSAGES } from "@papertwig/core/form-access";
import { hashPassword } from "@papertwig/core/form-password";
import { sealGoogleTicket } from "@papertwig/core/google-email";
import { GOOGLE_ERRORS } from "@papertwig/core/google-rules";
import { parsePagesUrl } from "@papertwig/core/pages-url";
import type { PlanKey } from "@papertwig/core/plans";
import { SUBMIT_ERRORS } from "@papertwig/core/submit";
import type { TurnstileResult } from "@papertwig/core/turnstile";
import type { SendCodeResult } from "@papertwig/db/email-code";
import type { SubmitTarget } from "@papertwig/db/public-submission";
import { describe, expect, it, vi } from "vitest";
import {
  type CheckCodeDeps,
  type FormGoogleDeps,
  handleCheckCode,
  handleFormGoogle,
  handleSendCode,
  type SendCodeDeps,
} from "./email-code.ts";

const site = parsePagesUrl("https://{project}.papertwig.link");
if (!site) throw new Error("bad setting");

const VERSION = "0193b0a0-0000-7000-8000-0000000000a1";
const CODE_ID = "0193b0a0-0000-7000-8000-0000000000d1";
const NOW = new Date("2026-12-26T10:00:00Z");
const definition = FormDefinition.parse({
  layout: "steps",
  questions: [
    { id: "mail", type: "email", label: "Email", required: false, verify: true },
    { id: "work", type: "email", label: "Work", required: false, verify: true, businessOnly: true },
    { id: "plain", type: "email", label: "Other email", required: false },
    { id: "name", type: "short_text", label: "Name", required: false },
  ],
});
const target: SubmitTarget = {
  workspaceId: "ws",
  formId: "f",
  versionId: VERSION,
  schema: definition,
  passwordHash: null,
  kind: "form",
  name: "Apply",
  olderProjects: 0,
};

const common = () => ({
  site,
  allow: vi.fn(async () => true),
  findTarget: vi.fn(async (): Promise<SubmitTarget | null> => target),
  now: () => NOW,
});
const sending = (over: Partial<SendCodeDeps> = {}) => ({
  ...common(),
  verify: vi.fn(async (): Promise<TurnstileResult> => ({ ok: true })),
  plan: vi.fn(async (): Promise<PlanKey> => "starter"),
  send: vi.fn(async (): Promise<SendCodeResult> => ({ ok: true, id: CODE_ID, jobId: "job" })),
  enqueue: vi.fn(async () => {}),
  ...over,
});
const checking = (over: Partial<CheckCodeDeps> = {}) => ({
  ...common(),
  check: vi.fn(async (): Promise<"ok" | "wrong" | "expired"> => "ok"),
  ...over,
});

const post = (path: string, body: object, origin = "https://acme.papertwig.link") =>
  new Request(`https://acme.papertwig.link${path}?form=apply`, {
    method: "POST",
    headers: { host: "acme.papertwig.link", origin, "cf-connecting-ip": "203.0.113.9" },
    body: JSON.stringify(body),
  });
const read = async (res: Response) => ({ status: res.status, body: await res.json() });
const ask = (d: SendCodeDeps, over: object = {}, origin?: string) =>
  handleSendCode(
    post(
      "/verify/code",
      {
        versionId: VERSION,
        questionId: "mail",
        email: " Ada@Example.com ",
        turnstileToken: "t",
        ...over,
      },
      origin,
    ),
    d,
  ).then(read);
const guess = (d: CheckCodeDeps, code = "123456", origin?: string) =>
  handleCheckCode(
    post("/verify/code/check", { versionId: VERSION, id: CODE_ID, code }, origin),
    d,
  ).then(read);

describe("handleSendCode", () => {
  it("sends a code to the address, normalised, and wakes the job", async () => {
    const d = sending();
    expect(await ask(d)).toEqual({ status: 201, body: { ok: true, id: CODE_ID } });
    expect(d.verify).toHaveBeenCalledWith("t", "203.0.113.9", "acme.papertwig.link");
    expect(d.send).toHaveBeenCalledWith(target, "ada@example.com", NOW);
    expect(d.enqueue).toHaveBeenCalledWith("job");
  });

  it("refuses another origin, too many requests, a bad body and an unknown form", async () => {
    const nothing = async (d: ReturnType<typeof sending>, status: number, over = {}, from = "") => {
      expect((await ask(d, over, from || undefined)).status).toBe(status);
      expect(d.send).not.toHaveBeenCalled();
    };
    await nothing(sending(), 403, {}, "https://evil.example");
    await nothing(sending({ allow: async () => false }), 429);
    await nothing(sending(), 400, { versionId: "x" });
    await nothing(sending({ findTarget: async () => null }), 404);
  });

  it("refuses a form behind a password or closed", async () => {
    const passwordHash = await hashPassword("hunter22");
    const locked = sending({ findTarget: async () => ({ ...target, passwordHash }) });
    expect(await ask(locked)).toMatchObject({
      status: 403,
      body: { message: SUBMIT_ERRORS.locked },
    });
    const schema = { ...definition, settings: { closed: true } };
    const closed = sending({ findTarget: async () => ({ ...target, schema }) });
    expect(await ask(closed)).toMatchObject({
      status: 403,
      body: { message: AVAILABILITY_MESSAGES.closed },
    });
    expect(locked.send).not.toHaveBeenCalled();
    expect(closed.send).not.toHaveBeenCalled();
  });

  it("emails only for a question that asks for codes, on a paid plan", async () => {
    const d = sending();
    for (const questionId of ["plain", "name", "gone"])
      expect((await ask(d, { questionId })).status).toBe(400);
    expect(d.send).not.toHaveBeenCalled();
    const free = sending({ plan: async () => "free" });
    expect((await ask(free)).status).toBe(400);
    expect(free.send).not.toHaveBeenCalled();
  });

  it("refuses an address the question would not take, before the bot check", async () => {
    const d = sending();
    for (const over of [
      { email: "" },
      { email: "ada" },
      { questionId: "work", email: "ada@gmail.com" },
    ])
      expect((await ask(d, over)).status).toBe(400);
    expect(d.verify).not.toHaveBeenCalled();
  });

  it("refuses a failed bot check, and says when to ask again", async () => {
    const bot = sending({ verify: async () => ({ ok: false, reason: "rejected" }) });
    expect(await ask(bot)).toMatchObject({ status: 403, body: { message: SUBMIT_ERRORS.human } });
    expect(bot.send).not.toHaveBeenCalled();
    const soon = sending({ send: async () => ({ ok: false, error: "too_soon" }) });
    expect(await ask(soon)).toMatchObject({ status: 429, body: { message: CODE_ERRORS.tooSoon } });
    const many = sending({ send: async () => ({ ok: false, error: "too_many" }) });
    expect(await ask(many)).toMatchObject({ status: 429, body: { message: CODE_ERRORS.tooMany } });
    expect(many.enqueue).not.toHaveBeenCalled();
  });
});

describe("handleCheckCode", () => {
  it("takes the right code for this form", async () => {
    const d = checking();
    expect(await guess(d)).toEqual({ status: 200, body: { ok: true } });
    expect(d.check).toHaveBeenCalledWith(target, { id: CODE_ID, code: "123456", now: NOW });
  });

  it("says when a code is wrong or no longer works", async () => {
    for (const result of ["wrong", "expired"] as const)
      expect(await guess(checking({ check: async () => result }))).toMatchObject({
        status: 400,
        body: { message: CODE_ERRORS[result] },
      });
  });

  it("counts no guess from another origin, past the rate limit or in the wrong shape", async () => {
    const d = checking();
    expect((await guess(d, "123456", "https://evil.example")).status).toBe(403);
    expect((await guess(d, "12a456")).status).toBe(400);
    const fast = checking({ allow: async () => false });
    expect((await guess(fast)).status).toBe(429);
    expect(d.check).not.toHaveBeenCalled();
    expect(fast.check).not.toHaveBeenCalled();
  });
});

describe("handleFormGoogle", () => {
  const nonce = "a".repeat(32);
  const google = async (over: Partial<FormGoogleDeps> = {}) => {
    const key = await importSealKey(btoa("k".repeat(32)));
    const deps = {
      ...common(),
      key: async () => key,
      plan: async (): Promise<PlanKey> => "starter",
      keep: vi.fn(async () => CODE_ID),
      ...over,
    };
    const press = async (questionId = "mail", body: object = {}, from?: string) => {
      const ticket = await sealGoogleTicket(
        key,
        { origin: "https://acme.papertwig.link", nonce, email: "ada@gmail.com" },
        NOW,
      );
      const sent = { versionId: VERSION, questionId, ticket, nonce, ...body };
      return handleFormGoogle(post("/verify/google", sent, from), deps).then(read);
    };
    return { deps, press };
  };

  it("keeps the email Google proved, as a code typed in", async () => {
    const { deps, press } = await google();
    expect(await press()).toEqual({
      status: 201,
      body: { ok: true, id: CODE_ID, email: "ada@gmail.com" },
    });
    expect(deps.keep).toHaveBeenCalledWith(target, "ada@gmail.com", NOW);
  });

  it("keeps nothing for a ticket that isn't this press's", async () => {
    const { deps, press } = await google();
    const refused = { status: 400, body: { ok: false, message: GOOGLE_ERRORS.failed } };
    expect(await press("mail", { nonce: "b".repeat(32) })).toEqual(refused);
    expect(await press("mail", { ticket: "e30" })).toEqual(refused);
    expect((await press("mail", {}, "https://evil.example")).status).toBe(403);
    expect(deps.keep).not.toHaveBeenCalled();
  });

  it("keeps nothing where the question asks for no proof: another plan, question or address", async () => {
    const free = await google({ plan: async () => "free" });
    expect((await free.press()).status).toBe(400);
    const { deps, press } = await google();
    expect((await press("plain")).status).toBe(400);
    // "Only business emails": Gmail isn't one.
    expect((await press("work")).status).toBe(400);
    const closed = await google({
      findTarget: async () => ({
        ...target,
        schema: { ...definition, settings: { closed: true } },
      }),
    });
    expect((await closed.press()).status).toBe(403);
    for (const d of [free.deps, deps, closed.deps]) expect(d.keep).not.toHaveBeenCalled();
  });
});
