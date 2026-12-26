import { FormDefinition, importSealKey } from "@papertwig/core";
import { AVAILABILITY_MESSAGES, answeredCookie, unlockCookie } from "@papertwig/core/form-access";
import { hashPassword, unlockToken } from "@papertwig/core/form-password";
import { UNCONFIRMED_MESSAGE } from "@papertwig/core/form-rules";
import { type PagesSite, parsePagesUrl } from "@papertwig/core/pages-url";
import { PLANS, type PlanKey } from "@papertwig/core/plans";
import { SUBMIT_BODY_BYTES, SUBMIT_ERRORS } from "@papertwig/core/submit";
import { hashVerifyToken } from "@papertwig/core/waitlist";
import type {
  NewSubmission,
  StoreSubmissionResult,
  SubmitTarget,
} from "@papertwig/db/public-submission";
import type { WaitlistJoin } from "@papertwig/db/public-waitlist";
import { describe, expect, it, vi } from "vitest";
import { handleSubmit, type SubmitDeps } from "./submit.ts";

const parsed = parsePagesUrl("https://{project}.papertwig.link");
if (!parsed) throw new Error("bad setting");
const site: PagesSite = parsed;

// "skip" = yes jumps past "why" to "cv"; "why" is required when shown.
const definition: FormDefinition = FormDefinition.parse({
  layout: "single",
  questions: [
    {
      id: "skip",
      type: "single_choice",
      label: "Skip?",
      required: true,
      options: [
        { id: "yes", label: "Yes" },
        { id: "no", label: "No" },
      ],
      rules: [
        {
          when: {
            match: "all",
            conditions: [{ left: { answer: "skip" }, op: "any_of", value: ["yes"] }],
          },
          jump: { question: "cv" },
        },
      ],
    },
    { id: "why", type: "short_text", label: "Why", required: true },
    {
      id: "cv",
      type: "file_upload",
      label: "CV",
      required: false,
      maxFiles: 2,
      maxFileBytes: 1024,
      kinds: ["pdf"],
    },
  ],
});

const VERSION = "0193b0a0-0000-7000-8000-0000000000a1";
const KEY = "0193b0a0-0000-7000-8000-0000000000b1";
const FILE = "0193b0a0-0000-7000-8000-0000000000c1";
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
const NOW = new Date("2026-12-09T10:00:00Z");

function deps(over: Partial<SubmitDeps> = {}) {
  return {
    site,
    allow: vi.fn(async () => true),
    findTarget: vi.fn(async (): Promise<SubmitTarget | null> => target),
    exists: vi.fn(async () => false),
    verify: vi.fn(async () => ({ ok: true }) as const),
    plan: vi.fn(async (): Promise<PlanKey> => "free"),
    confirmed: vi.fn(async () => true),
    store: vi.fn(
      async (): Promise<StoreSubmissionResult> => ({
        ok: true,
        duplicate: false,
        id: "s",
        status: "accepted",
        jobId: null,
        webhookJobId: null,
        emailJobIds: [],
      }),
    ),
    outboxKey: vi.fn(() => importSealKey(btoa("k".repeat(32)))),
    enqueue: vi.fn(async () => {}),
    completed: vi.fn(async () => {}),
    now: () => NOW,
    ...over,
  } satisfies SubmitDeps;
}

const valid = {
  versionId: VERSION,
  idempotencyKey: KEY,
  answers: { skip: "no", why: "Because", cv: [FILE] },
  turnstileToken: "token",
};

function request(
  body: unknown,
  {
    host = "acme.papertwig.link",
    origin = "https://acme.papertwig.link",
    query = "form=apply",
    cookie = null,
  }: Partial<Record<"host" | "origin" | "query" | "cookie", string | null>> = {},
) {
  const headers = new Headers({ "content-type": "application/json" });
  if (cookie) headers.set("cookie", cookie);
  if (host) headers.set("host", host);
  if (origin) headers.set("origin", origin);
  headers.set("cf-connecting-ip", "203.0.113.9");
  return new Request(`https://acme.papertwig.link/submit?${query}`, {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function json(res: Response) {
  return {
    status: res.status,
    body: (await res.json()) as { ok: boolean; message?: string; problems?: object },
  };
}

describe("handleSubmit", () => {
  it("takes a response on a listed custom domain, checking the token against the project's host", async () => {
    const customHost = vi.fn(async (h: string) => (h === "forms.example.com" ? "acme" : null));
    const d = deps({ site: { ...site, customHost } });
    const res = await handleSubmit(
      request(valid, { host: "forms.example.com", origin: "https://forms.example.com" }),
      d,
    );
    expect(res.status).toBe(201);
    expect(d.findTarget).toHaveBeenCalledWith("acme", "apply", VERSION);
    expect(d.verify).toHaveBeenCalledWith("token", "203.0.113.9", "acme.papertwig.link");
    // A host that is not listed, or posted from the pages address, is refused.
    const other = deps({ site: { ...site, customHost } });
    expect(
      (
        await handleSubmit(
          request(valid, { host: "x.example.org", origin: "https://x.example.org" }),
          other,
        )
      ).status,
    ).toBe(404);
    expect((await handleSubmit(request(valid, { host: "forms.example.com" }), other)).status).toBe(
      403,
    );
    expect(other.findTarget).not.toHaveBeenCalled();
  });

  it("stores a valid response under the version's workspace with the plan's limits", async () => {
    const d = deps();
    expect(await json(await handleSubmit(request(valid), d))).toEqual({
      status: 201,
      body: { ok: true },
    });
    expect(d.findTarget).toHaveBeenCalledWith("acme", "apply", VERSION);
    expect(d.allow).toHaveBeenCalledWith("submit:203.0.113.9");
    expect(d.verify).toHaveBeenCalledWith("token", "203.0.113.9", "acme.papertwig.link");
    expect(d.store).toHaveBeenCalledWith(target, {
      formId: "f",
      versionId: VERSION,
      idempotencyKey: KEY,
      answers: { skip: "no", why: "Because", cv: [FILE] },
      hidden: {},
      variables: {},
      provedEmail: null,
      spam: false,
      uploads: [{ questionId: "cv", ids: [FILE] }],
      responsesLimit: PLANS.free.limits.responses,
      most: { locked: PLANS.free.limits.extraResponses },
      submissionFileBytes: PLANS.free.limits.submissionFileBytes,
      webhooks: { key: expect.any(CryptoKey) },
      now: NOW,
    });
  });

  it("walks the logic on the server: a skipped question is dropped, not required", async () => {
    const d = deps();
    const body = { ...valid, answers: { skip: "yes", why: "sneaked in" } };
    expect((await handleSubmit(request(body), d)).status).toBe(201);
    expect(d.store).toHaveBeenCalledWith(
      target,
      expect.objectContaining({ answers: { skip: "yes" }, uploads: [] }),
    );
  });

  it("stores the variables it worked out itself, never what the browser sent", async () => {
    const scored: FormDefinition = {
      ...definition,
      variables: [{ id: "score", initial: 1 }],
      questions: definition.questions.map((q) =>
        q.id === "why" ? { ...q, rules: [{ set: [{ var: "score", op: "add", value: 10 }] }] } : q,
      ),
    };
    const d = deps({ findTarget: vi.fn(async () => ({ ...target, schema: scored })) });
    const body = { ...valid, variables: { score: 999 } };
    expect((await handleSubmit(request(body), d)).status).toBe(201);
    expect(d.store).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ variables: { score: 11 } }),
    );
  });

  it("refuses a missing required answer with its question's problem, before Turnstile", async () => {
    const d = deps();
    const res = await json(await handleSubmit(request({ ...valid, answers: { skip: "no" } }), d));
    expect(res.status).toBe(400);
    expect(res.body.message).toBe(SUBMIT_ERRORS.invalid);
    expect(Object.keys(res.body.problems ?? {})).toEqual(["why"]);
    expect(d.verify).not.toHaveBeenCalled();
    expect(d.store).not.toHaveBeenCalled();
  });

  it("answers a response already stored under the key as success, without Turnstile", async () => {
    const d = deps({ exists: vi.fn(async () => true) });
    expect(await json(await handleSubmit(request(valid), d))).toEqual({
      status: 200,
      body: { ok: true },
    });
    expect(d.verify).not.toHaveBeenCalled();
    expect(d.store).not.toHaveBeenCalled();
  });

  it("answers a key that arrived meanwhile (duplicate) as success", async () => {
    const d = deps({ store: vi.fn(async () => ({ ok: true, duplicate: true }) as const) });
    expect((await handleSubmit(request(valid), d)).status).toBe(200);
  });

  it("refuses when Turnstile fails, and stores nothing", async () => {
    const d = deps({ verify: vi.fn(async () => ({ ok: false, reason: "rejected" }) as const) });
    expect(await json(await handleSubmit(request(valid), d))).toEqual({
      status: 403,
      body: { ok: false, message: SUBMIT_ERRORS.human },
    });
    expect(d.store).not.toHaveBeenCalled();
  });

  it("refuses a form whose project is beyond the plan, before Turnstile, and stores nothing", async () => {
    // Free allows one project: a form in the second oldest is locked after a downgrade.
    const d = deps({ findTarget: vi.fn(async () => ({ ...target, olderProjects: 1 })) });
    expect(await json(await handleSubmit(request(valid), d))).toEqual({
      status: 403,
      body: { ok: false, message: AVAILABILITY_MESSAGES.locked },
    });
    expect(d.verify).not.toHaveBeenCalled();
    expect(d.store).not.toHaveBeenCalled();
    // On Starter (3 projects) the same form takes responses.
    const starter = deps({
      findTarget: vi.fn(async () => ({ ...target, olderProjects: 1 })),
      plan: vi.fn(async () => "starter" as const),
    });
    expect((await handleSubmit(request(valid), starter)).status).toBe(201);
  });

  it("stores a filled honeypot as spam and tells the visitor it worked", async () => {
    const d = deps();
    const res = await handleSubmit(request({ ...valid, website: "https://spam.example" }), d);
    expect(res.status).toBe(201);
    expect(d.store).toHaveBeenCalledWith(target, expect.objectContaining({ spam: true }));
  });

  it("still checks Turnstile when the honeypot is filled", async () => {
    const d = deps({ verify: vi.fn(async () => ({ ok: false, reason: "rejected" }) as const) });
    const res = await handleSubmit(request({ ...valid, website: "x" }), d);
    expect(res.status).toBe(403);
    expect(d.store).not.toHaveBeenCalled();
  });

  it.each([
    ["no host", { host: null }, 404],
    ["a host outside the pages domain", { host: "evil.example" }, 404],
    ["another origin", { origin: "https://evil.example" }, 403],
    ["no origin", { origin: null }, 403],
    ["another project's origin", { origin: "https://other.papertwig.link" }, 403],
    ["plain http origin", { origin: "http://acme.papertwig.link" }, 403],
    ["no form", { query: "" }, 400],
    ["a bad form slug", { query: "form=Bad_Slug" }, 400],
  ] as const)("refuses %s", async (_name, opts, status) => {
    const d = deps();
    expect((await handleSubmit(request(valid, opts), d)).status).toBe(status);
    expect(d.store).not.toHaveBeenCalled();
  });

  it("refuses over the rate limit before reading the database", async () => {
    const d = deps({ allow: vi.fn(async () => false) });
    expect(await json(await handleSubmit(request(valid), d))).toEqual({
      status: 429,
      body: { ok: false, message: SUBMIT_ERRORS.tooMany },
    });
    expect(d.findTarget).not.toHaveBeenCalled();
  });

  it.each([
    ["broken JSON", "{"],
    ["not an object", "[]"],
    ["a bad version id", { ...valid, versionId: "v1" }],
    ["a bad idempotency key", { ...valid, idempotencyKey: "x" }],
    ["no idempotency key", { ...valid, idempotencyKey: undefined }],
    ["a token too long", { ...valid, turnstileToken: "t".repeat(2049) }],
  ])("refuses %s", async (_name, body) => {
    const d = deps();
    expect((await handleSubmit(request(body), d)).status).toBe(400);
    expect(d.findTarget).not.toHaveBeenCalled();
  });

  it("refuses a body over the cap, whatever it declares", async () => {
    const big = { ...valid, answers: { why: "x".repeat(SUBMIT_BODY_BYTES) } };
    expect((await handleSubmit(request(big), deps())).status).toBe(413);
  });

  it("refuses a version that is not a published version of this form", async () => {
    const d = deps({ findTarget: vi.fn(async () => null) });
    expect(await json(await handleSubmit(request(valid), d))).toEqual({
      status: 404,
      body: { ok: false, message: SUBMIT_ERRORS.notTaking },
    });
    expect(d.verify).not.toHaveBeenCalled();
  });

  it.each([
    ["files", 409, SUBMIT_ERRORS.files],
    ["files_too_big", 413, SUBMIT_ERRORS.tooBig],
    ["form_not_found", 404, SUBMIT_ERRORS.notTaking],
  ] as const)("maps a store refusal %s", async (error, status, message) => {
    const d = deps({ store: vi.fn(async () => ({ ok: false, error }) as const) });
    expect(await json(await handleSubmit(request(valid), d))).toEqual({
      status,
      body: { ok: false, message },
    });
  });

  it("lets a database error through (logged by the Worker as a 500)", async () => {
    const d = deps({
      store: vi.fn(async () => {
        throw new Error("db down");
      }),
    });
    await expect(handleSubmit(request(valid), d)).rejects.toThrow("db down");
  });
});

describe("handleSubmit and webhooks", () => {
  const storeArg = (d: { store: unknown }) =>
    (d.store as ReturnType<typeof vi.fn>).mock.calls[0]?.[1] as { webhooks?: { key: CryptoKey } };

  it("asks for no webhook job for spam", async () => {
    const d = deps();
    await handleSubmit(request({ ...valid, website: "https://spam.example" }), d);
    expect(storeArg(d).webhooks).toBeUndefined();
  });

  it("passes the key, on Free too, and wakes the jobs Worker for the job", async () => {
    const d = deps({
      store: vi.fn(
        async (): Promise<StoreSubmissionResult> => ({
          ok: true,
          duplicate: false,
          id: "s",
          status: "accepted",
          jobId: null,
          webhookJobId: "hook-job",
          emailJobIds: [],
        }),
      ),
    });
    const res = await handleSubmit(request(valid), d);
    expect(res.status).toBe(201);
    expect(storeArg(d).webhooks?.key).toBeInstanceOf(CryptoKey);
    expect(d.enqueue).toHaveBeenCalledWith("hook-job");
  });
});

describe("handleSubmit's response emails (slice 4b)", () => {
  const form = (settings: FormDefinition["settings"], kind: "form" | "waitlist" = "form") => ({
    ...target,
    kind,
    schema: FormDefinition.parse({
      layout: "steps",
      questions: [
        { id: "mail", type: "email", label: "Email", required: false },
        { id: "name", type: "short_text", label: "Name", required: false },
      ],
      settings,
    }),
  });
  const answered = (answers: Record<string, unknown>) => ({
    versionId: VERSION,
    idempotencyKey: KEY,
    answers,
    turnstileToken: "token",
  });
  const emailsOf = (d: { store: unknown }) =>
    ((d.store as ReturnType<typeof vi.fn>).mock.calls[0]?.[1] as NewSubmission | undefined)?.emails;
  const run = async (
    t: SubmitTarget,
    answers: Record<string, unknown>,
    plan: "free" | "starter" | "pro" = "starter",
    over: Partial<SubmitDeps> = {},
    body: Record<string, unknown> = {},
  ) => {
    const d = deps({
      findTarget: vi.fn(async () => t),
      plan: vi.fn(async () => plan),
      ...over,
    });
    const res = await handleSubmit(request({ ...answered(answers), ...body }), d);
    return { d, res, emails: emailsOf(d) };
  };
  const both = { notify: true as const, thankYou: { on: true as const } };

  it("asks for the owners' email and a thank-you to the form's only Email question", async () => {
    const { emails } = await run(form(both), { mail: "ada@example.com" });
    expect(emails).toMatchObject({ notify: true, thankYou: true });
    expect(emails?.key).toBeInstanceOf(CryptoKey);
  });

  it("stops the owners' email at the plan's month of responses", async () => {
    const limitOn = async (plan: "starter" | "pro") =>
      (await run(form(both), { mail: "ada@example.com" }, plan)).emails?.notifyLimit;
    expect(await limitOn("starter")).toBe(10_000);
    expect(await limitOn("pro")).toBe(25_000);
  });

  it("asks for no thank-you without that answer, and nothing when both are off", async () => {
    expect((await run(form(both), { name: "Ada" })).emails).toMatchObject({
      notify: true,
      thankYou: false,
    });
    expect((await run(form({}), { mail: "ada@example.com" })).emails).toBeUndefined();
  });

  it("asks for neither on Free, where both are paid, nor for spam", async () => {
    expect((await run(form(both), { mail: "ada@example.com" }, "free")).emails).toBeUndefined();
    const spam = await run(
      form(both),
      { mail: "ada@example.com" },
      "starter",
      {},
      { website: "x" },
    );
    expect(spam.emails).toBeUndefined();
  });

  it("never thanks on a waitlist, which sends its own confirmation", async () => {
    const { emails } = await run(form(both, "waitlist"), { mail: "ada@example.com" });
    expect(emails).toMatchObject({ notify: true, thankYou: false });
  });

  it("wakes the jobs Worker for each email job, not for a repeat", async () => {
    const store = vi.fn(
      async (): Promise<StoreSubmissionResult> => ({
        ok: true,
        duplicate: false,
        id: "s",
        status: "accepted",
        jobId: null,
        webhookJobId: null,
        emailJobIds: ["notify-job", "thanks-job"],
      }),
    );
    const { d, res } = await run(form(both), { mail: "ada@example.com" }, "starter", { store });
    expect(res.status).toBe(201);
    expect(d.enqueue).toHaveBeenCalledWith("notify-job");
    expect(d.enqueue).toHaveBeenCalledWith("thanks-job");
  });
});

describe("handleSubmit with access settings", () => {
  const withSettings = (settings: FormDefinition["settings"]): SubmitTarget => ({
    ...target,
    schema: { ...definition, settings },
  });

  it("refuses a form with a password without this browser's unlock cookie", async () => {
    const hash = await hashPassword("open sesame");
    const d = deps({ findTarget: vi.fn(async () => ({ ...target, passwordHash: hash })) });
    expect(await json(await handleSubmit(request(valid), d))).toEqual({
      status: 403,
      body: { ok: false, message: SUBMIT_ERRORS.locked },
    });
    const forged = `${unlockCookie("f")}=nope`;
    expect((await handleSubmit(request(valid, { cookie: forged }), d)).status).toBe(403);
    expect(d.store).not.toHaveBeenCalled();
  });

  it("accepts a form with a password once the unlock cookie matches", async () => {
    const hash = await hashPassword("open sesame");
    const d = deps({ findTarget: vi.fn(async () => ({ ...target, passwordHash: hash })) });
    const cookie = `other=1; ${unlockCookie("f")}=${await unlockToken(hash, "f")}`;
    expect((await handleSubmit(request(valid, { cookie }), d)).status).toBe(201);
  });

  it.each([
    ["closed by hand", { closed: true }],
    ["closed on a date that has passed", { closeAt: "2026-12-09T09:59:00Z" }],
  ] as const)("refuses a form %s", async (_, settings) => {
    const d = deps({ findTarget: vi.fn(async () => withSettings(settings)) });
    expect(await json(await handleSubmit(request(valid), d))).toEqual({
      status: 403,
      body: { ok: false, message: AVAILABILITY_MESSAGES.closed },
    });
    expect(d.store).not.toHaveBeenCalled();
  });

  it("accepts a form whose closing date is still ahead", async () => {
    const d = deps({
      findTarget: vi.fn(async () => withSettings({ closeAt: "2026-12-10T00:00:00Z" })),
    });
    expect((await handleSubmit(request(valid), d)).status).toBe(201);
  });

  it("still answers a retry of a stored response after the form closed", async () => {
    const d = deps({
      findTarget: vi.fn(async () => withSettings({ closed: true })),
      exists: vi.fn(async () => true),
    });
    expect((await handleSubmit(request(valid), d)).status).toBe(200);
  });

  it("passes the cap to the store and maps a full form", async () => {
    const d = deps({
      findTarget: vi.fn(async () => withSettings({ maxResponses: 3 })),
      store: vi.fn(async () => ({ ok: false, error: "full" }) as const),
    });
    expect(await json(await handleSubmit(request(valid), d))).toEqual({
      status: 403,
      body: { ok: false, message: AVAILABILITY_MESSAGES.full },
    });
    expect(d.store).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ maxResponses: 3 }),
    );
  });

  it("says the form stopped when the account's extra responses are at the plan's most", async () => {
    const d = deps({ store: vi.fn(async () => ({ ok: false, error: "stopped" }) as const) });
    expect(await json(await handleSubmit(request(valid), d))).toEqual({
      status: 403,
      body: { ok: false, message: "This form stopped accepting responses." },
    });
    expect(d.completed).not.toHaveBeenCalled();
  });

  it("on Pro locks nothing, and takes 75,000 responses a month in all", async () => {
    const d = deps({ plan: vi.fn(async () => "pro" as const) });
    await handleSubmit(request(valid), d);
    expect(d.store).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ responsesLimit: null, most: { month: 75_000 } }),
    );
  });

  it("sets the answered cookie for a one-per-person form, and refuses a second response", async () => {
    const d = deps({ findTarget: vi.fn(async () => withSettings({ onePerPerson: true })) });
    const first = await handleSubmit(request(valid), d);
    expect(first.status).toBe(201);
    const set = first.headers.get("set-cookie") ?? "";
    expect(set).toContain(`${answeredCookie("f")}=1`);
    expect(set).toContain("HttpOnly");
    expect(set).toContain("Secure");
    const again = await handleSubmit(request(valid, { cookie: `${answeredCookie("f")}=1` }), d);
    expect(await json(again)).toEqual({
      status: 403,
      body: { ok: false, message: AVAILABILITY_MESSAGES.answered },
    });
  });

  it("sets no cookie when the form allows several responses", async () => {
    const res = await handleSubmit(request(valid), deps());
    expect(res.headers.get("set-cookie")).toBeNull();
  });
});

describe("handleSubmit on a waitlist", () => {
  const waitlist: SubmitTarget = {
    ...target,
    kind: "waitlist",
    name: "Launch",
    schema: FormDefinition.parse({
      layout: "steps",
      questions: [
        { id: "q1", type: "email", label: "Email", required: true },
        { id: "q2", type: "short_text", label: "Name", required: false },
      ],
    }),
  };
  const join = { versionId: VERSION, idempotencyKey: KEY, answers: { q1: " Ada@Example.com " } };
  const stored = (over: Partial<Extract<StoreSubmissionResult, { duplicate: false }>> = {}) =>
    vi.fn(
      async (): Promise<StoreSubmissionResult> => ({
        ok: true,
        duplicate: false,
        id: "s",
        status: "accepted",
        jobId: "job",
        webhookJobId: null,
        emailJobIds: [],
        ...over,
      }),
    );
  const sent = (store: ReturnType<typeof stored>) =>
    (store.mock.calls[0] as unknown as [SubmitTarget, { waitlist?: WaitlistJoin }])[1].waitlist;

  it("passes the email, normalised, with a new link to this host, and wakes the jobs Worker", async () => {
    const store = stored();
    const d = deps({ findTarget: vi.fn(async () => waitlist), store });
    expect((await handleSubmit(request(join), d)).status).toBe(201);
    const w = sent(store);
    if (!w) throw new Error("no join");
    expect(w.email).toBe("ada@example.com");
    expect(w.payload.email).toBe("ada@example.com");
    expect(w.payload.formName).toBe("Launch");
    const link = new URL(w.payload.url);
    expect(`${link.origin}${link.pathname}`).toBe("https://acme.papertwig.link/verify");
    const token = link.searchParams.get("token") ?? "";
    expect([...link.searchParams.keys()]).toEqual(["token"]);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(w.tokenHash).toBe(await hashVerifyToken(token));
    expect(d.enqueue).toHaveBeenCalledWith("job");
  });

  it("answers a repeat email exactly like a new one, and wakes nobody when no email is due", async () => {
    const first = deps({ findTarget: vi.fn(async () => waitlist), store: stored() });
    const again = deps({
      findTarget: vi.fn(async () => waitlist),
      store: stored({ jobId: null, again: true }),
    });
    const a = await handleSubmit(request(join), first);
    const b = await handleSubmit(request(join), again);
    expect(b.status).toBe(a.status);
    expect(await b.text()).toBe(await a.text());
    expect([...b.headers]).toEqual([...a.headers]);
    expect(again.enqueue).not.toHaveBeenCalled();
  });

  it("gives a new link each time", async () => {
    const store = stored();
    const d = deps({ findTarget: vi.fn(async () => waitlist), store });
    await handleSubmit(request(join), d);
    await handleSubmit(request(join), d);
    const urls = store.mock.calls.map(
      (c) => (c as unknown as [SubmitTarget, { waitlist: WaitlistJoin }])[1].waitlist.payload.url,
    );
    expect(new Set(urls).size).toBe(2);
  });

  it("lists no spam: a filled honeypot carries no join and reads no key", async () => {
    const store = stored({ jobId: null });
    const d = deps({ findTarget: vi.fn(async () => waitlist), store });
    const res = await handleSubmit(request({ ...join, website: "x" }), d);
    expect(res.status).toBe(201);
    expect(sent(store)).toBeUndefined();
    expect(d.outboxKey).not.toHaveBeenCalled();
  });

  it("does not wake the jobs Worker for a duplicate", async () => {
    const d = deps({
      findTarget: vi.fn(async () => waitlist),
      store: vi.fn(async () => ({ ok: true, duplicate: true }) as const),
    });
    expect((await handleSubmit(request(join), d)).status).toBe(200);
    expect(d.enqueue).not.toHaveBeenCalled();
  });

  it("carries no join for an ordinary form", async () => {
    const store = stored({ jobId: null });
    const d = deps({ store });
    await handleSubmit(request({ ...valid, ref: "0123abcdef" }), d);
    expect(sent(store)).toBeUndefined();
  });

  it("passes a link's ref code, read in lower case; a bad or missing one is null", async () => {
    const refs = async (ref: string | undefined) => {
      const store = stored();
      const d = deps({ findTarget: vi.fn(async () => waitlist), store });
      const res = await handleSubmit(request({ ...join, ref }), d);
      return { status: res.status, body: await res.text(), ref: sent(store)?.ref };
    };
    const good = await refs(" 0123ABCDEF ");
    expect(good.ref).toBe("0123abcdef");
    for (const bad of [undefined, "", "short", "0123abcdei", "0123abcdef'"]) {
      // The visitor's reply never says whether the code was any good.
      expect(await refs(bad)).toEqual({ status: good.status, body: good.body, ref: null });
    }
  });

  it("refuses a ref longer than any link carries, as a bad request", async () => {
    const d = deps({ findTarget: vi.fn(async () => waitlist), store: stored() });
    const res = await handleSubmit(request({ ...join, ref: "x".repeat(33) }), d);
    expect(res.status).toBe(400);
    expect(d.store).not.toHaveBeenCalled();
  });
});

describe("handleSubmit counts completions (form analytics)", () => {
  it("counts an accepted response once, with the request (for the owner's cookie)", async () => {
    const d = deps();
    const req = request(valid);
    expect((await handleSubmit(req, d)).status).toBe(201);
    expect(d.completed).toHaveBeenCalledTimes(1);
    expect(d.completed).toHaveBeenCalledWith(target, req);
  });

  it("does not count spam, a repeat of a stored response, or a refused one", async () => {
    const spam = deps();
    await handleSubmit(request({ ...valid, website: "x" }), spam);
    expect(spam.completed).not.toHaveBeenCalled();

    const again = deps({ store: vi.fn(async () => ({ ok: true, duplicate: true }) as const) });
    await handleSubmit(request(valid), again);
    expect(again.completed).not.toHaveBeenCalled();

    const known = deps({ exists: vi.fn(async () => true) });
    await handleSubmit(request(valid), known);
    expect(known.completed).not.toHaveBeenCalled();

    const full = deps({ store: vi.fn(async () => ({ ok: false, error: "full" }) as const) });
    await handleSubmit(request(valid), full);
    expect(full.completed).not.toHaveBeenCalled();

    const invalid = deps();
    await handleSubmit(request({ ...valid, answers: { skip: "no" } }), invalid);
    expect(invalid.completed).not.toHaveBeenCalled();
  });
});

describe("an email that needs its code", () => {
  const CODE = "0193b0a0-0000-7000-8000-0000000000d1";
  const asks: SubmitTarget = {
    ...target,
    schema: FormDefinition.parse({
      layout: "single",
      questions: [
        {
          id: "skip",
          type: "single_choice",
          label: "Skip?",
          required: true,
          options: [
            { id: "yes", label: "Yes" },
            { id: "no", label: "No" },
          ],
          rules: [
            {
              when: {
                match: "all",
                conditions: [{ left: { answer: "skip" }, op: "any_of", value: ["yes"] }],
              },
              jump: { question: "last" },
            },
          ],
        },
        { id: "mail", type: "email", label: "Email", required: false, verify: true },
        { id: "last", type: "short_text", label: "Last", required: false },
      ],
    }),
  };
  const paid = (over: Partial<SubmitDeps> = {}) =>
    deps({ findTarget: async () => asks, plan: async () => "starter", ...over });
  const send = (d: SubmitDeps, answers: object, confirmed?: object) =>
    handleSubmit(request({ ...valid, answers, confirmed }), d).then(json);
  const answered = { skip: "no", mail: "Ada@Example.com" };

  it("is refused without a code, before the bot check is used up", async () => {
    const d = paid();
    const res = await send(d, answered);
    expect(res).toMatchObject({ status: 400, body: { problems: { mail: UNCONFIRMED_MESSAGE } } });
    expect(d.verify).not.toHaveBeenCalled();
    expect(d.store).not.toHaveBeenCalled();
  });

  it("is refused when the code was for another address, and taken when it was for this one", async () => {
    const wrong = paid({ confirmed: vi.fn(async () => false) });
    expect((await send(wrong, answered, { mail: CODE })).status).toBe(400);
    const right = paid({ confirmed: vi.fn(async () => true) });
    expect((await send(right, answered, { mail: CODE })).status).toBe(201);
    expect(right.confirmed).toHaveBeenCalledWith(asks, CODE, "ada@example.com", NOW);
    expect(right.store).toHaveBeenCalledWith(
      asks,
      expect.objectContaining({ provedEmail: "ada@example.com" }),
    );
  });

  it("asks for nothing when left empty, skipped, or on the Free plan", async () => {
    expect((await send(paid(), { skip: "no" })).status).toBe(201);
    expect((await send(paid(), { ...answered, skip: "yes" })).status).toBe(201);
    const free = paid({ plan: async () => "free" });
    expect((await send(free, answered)).status).toBe(201);
    // Nobody checked it, so it counts as nothing proved.
    expect(free.store).toHaveBeenCalledWith(asks, expect.objectContaining({ provedEmail: null }));
  });
});
