import { importSealKey } from "@papertwig/core";
import { CODE_ERRORS } from "@papertwig/core/email-code";
import { sealGoogleTicket } from "@papertwig/core/google-email";
import { GOOGLE_ERRORS } from "@papertwig/core/google-rules";
import { parsePagesUrl } from "@papertwig/core/pages-url";
import { SUBMIT_ERRORS } from "@papertwig/core/submit";
import { TESTIMONIAL_ERRORS } from "@papertwig/core/testimonial";
import { collectPageOf } from "@papertwig/core/testimonial-collect";
import type { TurnstileResult } from "@papertwig/core/turnstile";
import type { SendCodeResult } from "@papertwig/db/email-code";
import type { Collection } from "@papertwig/db/public-testimonial";
import { describe, expect, it, vi } from "vitest";
import {
  type CheckTestimonialCodeDeps,
  handleCheckTestimonialCode,
  handleSendTestimonialCode,
  handleTestimonialGoogle,
  type SendTestimonialCodeDeps,
} from "./testimonial-code.ts";

const site = parsePagesUrl("https://{project}.papertwig.link");
if (!site) throw new Error("bad setting");

const CODE_ID = "0193b0a0-0000-7000-8000-0000000000d1";
const NOW = new Date("2026-12-26T10:00:00Z");
const collection: Collection = {
  workspaceId: "ws",
  projectId: "p",
  projectName: "Acme",
  plan: "starter",
  state: "open",
  badge: false,
  page: collectPageOf(null, "Acme"),
  logoId: null,
  asksEmail: true,
  invites: true,
};

const common = () => ({
  site,
  allow: vi.fn(async () => true),
  find: vi.fn(async (): Promise<Collection | null> => collection),
  now: () => NOW,
});
const sending = (over: Partial<SendTestimonialCodeDeps> = {}) => ({
  ...common(),
  verify: vi.fn(async (): Promise<TurnstileResult> => ({ ok: true })),
  send: vi.fn(async (): Promise<SendCodeResult> => ({ ok: true, id: CODE_ID, jobId: "job" })),
  enqueue: vi.fn(async () => {}),
  ...over,
});
const checking = (over: Partial<CheckTestimonialCodeDeps> = {}) => ({
  ...common(),
  check: vi.fn(async (): Promise<"ok" | "wrong" | "expired"> => "ok"),
  ...over,
});

const post = (path: string, body: object, origin = "https://acme.papertwig.link") =>
  new Request(`https://acme.papertwig.link${path}`, {
    method: "POST",
    headers: { host: "acme.papertwig.link", origin, "cf-connecting-ip": "203.0.113.9" },
    body: JSON.stringify(body),
  });
const read = async (res: Response) => ({ status: res.status, body: await res.json() });
const ask = (d: SendTestimonialCodeDeps, over: object = {}, origin?: string) =>
  handleSendTestimonialCode(
    post("/testimonial/code", { email: " Ada@Example.com ", turnstileToken: "t", ...over }, origin),
    d,
  ).then(read);
const guess = (d: CheckTestimonialCodeDeps, code = "123456", origin?: string) =>
  handleCheckTestimonialCode(
    post("/testimonial/code/check", { id: CODE_ID, code }, origin),
    d,
  ).then(read);

describe("handleSendTestimonialCode", () => {
  it("sends a code to the address, normalised, and wakes the job", async () => {
    const d = sending();
    expect(await ask(d)).toEqual({ status: 201, body: { ok: true, id: CODE_ID } });
    expect(d.verify).toHaveBeenCalledWith("t", "203.0.113.9", "acme.papertwig.link");
    expect(d.send).toHaveBeenCalledWith(collection, "ada@example.com", NOW);
    expect(d.enqueue).toHaveBeenCalledWith("job");
  });

  it("sends nothing for another site, too many at once, no email or a page that doesn't ask", async () => {
    const nothing = async (d: ReturnType<typeof sending>, status: number, over = {}, from = "") => {
      expect((await ask(d, over, from || undefined)).status).toBe(status);
      expect(d.send).not.toHaveBeenCalled();
    };
    await nothing(sending(), 403, {}, "https://evil.example");
    await nothing(sending({ allow: async () => false }), 429);
    await nothing(sending(), 400, { email: "ada" });
    await nothing(sending({ find: async () => null }), 404);
    await nothing(sending({ find: async () => ({ ...collection, state: "locked" }) }), 404);
    await nothing(sending({ find: async () => ({ ...collection, asksEmail: false }) }), 404);
  });

  it("sends nothing without the human check, and says when it is too soon or too many", async () => {
    const robot = sending({ verify: async () => ({ ok: false, reason: "rejected" }) });
    expect(await ask(robot)).toMatchObject({
      status: 403,
      body: { message: SUBMIT_ERRORS.human },
    });
    expect(robot.send).not.toHaveBeenCalled();
    for (const [error, message] of [
      ["too_soon", CODE_ERRORS.tooSoon],
      ["too_many", CODE_ERRORS.tooMany],
    ] as const) {
      const d = sending({ send: async () => ({ ok: false, error }) });
      expect(await ask(d)).toMatchObject({ status: 429, body: { message } });
      expect(d.enqueue).not.toHaveBeenCalled();
    }
  });
});

describe("handleCheckTestimonialCode", () => {
  it("takes the right code, and says when one is wrong or old", async () => {
    const d = checking();
    expect(await guess(d)).toEqual({ status: 200, body: { ok: true } });
    expect(d.check).toHaveBeenCalledWith(collection, { id: CODE_ID, code: "123456", now: NOW });
    for (const result of ["wrong", "expired"] as const)
      expect(await guess(checking({ check: async () => result }))).toEqual({
        status: 400,
        body: { ok: false, message: CODE_ERRORS[result] },
      });
  });

  it("looks at nothing for another site, too many guesses or something that isn't a code", async () => {
    const d = checking();
    expect((await guess(d, "123456", "https://evil.example")).status).toBe(403);
    expect((await guess(d, "12")).status).toBe(400);
    expect(d.check).not.toHaveBeenCalled();
    expect(await guess(checking({ allow: async () => false }))).toMatchObject({
      status: 429,
      body: { message: TESTIMONIAL_ERRORS.tooMany },
    });
  });
});

describe("handleTestimonialGoogle", () => {
  it("keeps the email Google proved, only where the page asks for one", async () => {
    const key = await importSealKey(btoa("k".repeat(32)));
    const nonce = "a".repeat(32);
    const press = async (over: object = {}, body: object = {}) => {
      const deps = { ...common(), key: async () => key, keep: vi.fn(async () => CODE_ID), ...over };
      const ticket = await sealGoogleTicket(
        key,
        { origin: "https://acme.papertwig.link", nonce, email: "ada@gmail.com" },
        NOW,
      );
      const request = post("/testimonial/google", { ticket, nonce, ...body });
      return { deps, ...(await read(await handleTestimonialGoogle(request, deps))) };
    };
    const kept = await press();
    expect(kept).toMatchObject({
      status: 201,
      body: { ok: true, id: CODE_ID, email: "ada@gmail.com" },
    });
    expect(kept.deps.keep).toHaveBeenCalledWith(collection, "ada@gmail.com", NOW);
    for (const [status, over, body] of [
      [404, { find: async () => ({ ...collection, asksEmail: false }) }, {}],
      [429, { allow: async () => false }, {}],
      [400, {}, { nonce: "b".repeat(32) }],
      [400, {}, { ticket: 1 }],
    ] as const) {
      const refused = await press(over, body);
      expect(refused.status).toBe(status);
      expect(refused.deps.keep).not.toHaveBeenCalled();
    }
    expect(await press({}, { nonce: "b".repeat(32) })).toMatchObject({
      body: { message: GOOGLE_ERRORS.failed },
    });
  });
});
