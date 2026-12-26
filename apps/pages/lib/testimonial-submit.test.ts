import { type PagesSite, parsePagesUrl } from "@papertwig/core/pages-url";
import { SUBMIT_TESTIMONIAL_BODY_BYTES, TESTIMONIAL_ERRORS } from "@papertwig/core/testimonial";
import { collectPageOf } from "@papertwig/core/testimonial-collect";
import type { Collection } from "@papertwig/db/public-testimonial";
import { describe, expect, it, vi } from "vitest";
import { handleTestimonialSubmit, type TestimonialSubmitDeps } from "./testimonial-submit.ts";

const parsed = parsePagesUrl("https://{project}.papertwig.link");
if (!parsed) throw new Error("bad setting");
const site: PagesSite = parsed;
const HOST = "acme.papertwig.link";
const KEY = "0190a000-0000-7000-8000-000000000001";

const collection: Collection = {
  workspaceId: "ws",
  projectId: "p",
  projectName: "Acme",
  plan: "free",
  state: "open",
  badge: true,
  page: collectPageOf(null, "Acme"),
  logoId: null,
  asksEmail: false,
  invites: false,
};

const enc = new TextEncoder();
// A PNG with a text chunk (metadata) that must not be stored.
// biome-ignore format: one chunk per line
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ...[0, 0, 0, 13], ...enc.encode("IHDR"), ...new Array(13).fill(0), 1, 2, 3, 4,
  ...[0, 0, 0, 7], ...enc.encode("tEXt"), ...enc.encode("GPS\0x,y"), 1, 2, 3, 4,
  ...[0, 0, 0, 0], ...enc.encode("IEND"), 1, 2, 3, 4,
]);

const fields = {
  rating: "4",
  text: "Saved us hours",
  name: "Ada Lovelace",
  role: "Founder",
  consent: "yes",
  submitKey: KEY,
  turnstileToken: "tok",
  website: "",
};

/** What is saved when nothing is said of an email. */
const noEmail = { email: "", emailId: "" };

function deps(over: Partial<TestimonialSubmitDeps> = {}) {
  return {
    site,
    allow: vi.fn(async () => true),
    verify: vi.fn(async () => ({ ok: true as const })),
    find: vi.fn(async () => collection),
    newId: () => "t-1",
    putAvatar: vi.fn(async () => {}),
    removeAvatar: vi.fn(async () => {}),
    isConfirmed: vi.fn(async () => true),
    invited: vi.fn<TestimonialSubmitDeps["invited"]>(async () => null),
    nudgePurchases: vi.fn(async () => {}),
    save: vi.fn(async () => ({ ok: true as const, stored: true })),
    ...over,
  };
}

function body(
  values: Record<string, string>,
  avatar?: { bytes: Uint8Array; name: string; type: string },
) {
  const form = new FormData();
  for (const [k, v] of Object.entries(values)) form.set(k, v);
  if (avatar)
    form.set("avatar", new File([avatar.bytes.slice()], avatar.name, { type: avatar.type }));
  return form;
}

function post(form: FormData | string, headers: Record<string, string> = {}) {
  return new Request(`https://${HOST}/testimonial/submit`, {
    method: "POST",
    headers: {
      host: HOST,
      origin: `https://${HOST}`,
      "cf-connecting-ip": "203.0.113.9",
      ...headers,
    },
    body: form,
  });
}

async function json(res: Response) {
  return {
    status: res.status,
    body: (await res.json()) as { ok: boolean; message?: string; problems?: unknown },
    cache: res.headers.get("cache-control"),
  };
}

describe("a visitor's testimonial", () => {
  it("is saved for the host's project after the human check, and never cached", async () => {
    const d = deps();
    expect(await json(await handleTestimonialSubmit(post(body(fields)), d))).toEqual({
      status: 201,
      body: { ok: true },
      cache: "no-store",
    });
    expect(d.allow).toHaveBeenCalledWith("testimonial:203.0.113.9");
    expect(d.verify).toHaveBeenCalledWith("tok", "203.0.113.9", HOST);
    expect(d.save).toHaveBeenCalledWith(
      "acme",
      "t-1",
      { ...fields, ...noEmail, rating: 4, video: null },
      null,
    );
    expect(d.putAvatar).not.toHaveBeenCalled();
  });

  it("keeps a YouTube or Loom video as its provider and id only, and refuses another site", async () => {
    const d = deps();
    const video = "https://youtu.be/dQw4w9WgXcQ?si=tracking&t=12";
    expect((await handleTestimonialSubmit(post(body({ ...fields, video })), d)).status).toBe(201);
    expect(d.save).toHaveBeenCalledWith(
      "acme",
      "t-1",
      { ...fields, ...noEmail, rating: 4, video: { provider: "youtube", id: "dQw4w9WgXcQ" } },
      null,
    );
    const bad = deps();
    const res = await json(
      await handleTestimonialSubmit(post(body({ ...fields, video: "https://vimeo.com/1" })), bad),
    );
    expect(res.status).toBe(400);
    expect(res.body.problems).toEqual({ video: TESTIMONIAL_ERRORS.video });
    expect(bad.save).not.toHaveBeenCalled();
  });

  it("keeps nothing for the questions its owner switched off", async () => {
    const asks = { role: false, photo: false, video: false };
    const d = deps({
      find: async () => ({ ...collection, page: { ...collection.page, asks } }),
    });
    const res = await handleTestimonialSubmit(
      post(
        body(
          { ...fields, video: "https://youtu.be/dQw4w9WgXcQ" },
          { bytes: PNG, name: "me.png", type: "image/png" },
        ),
      ),
      d,
    );
    expect(res.status).toBe(201);
    expect(d.putAvatar).not.toHaveBeenCalled();
    expect(d.save).toHaveBeenCalledWith(
      "acme",
      "t-1",
      { ...fields, ...noEmail, rating: 4, role: "", video: null },
      null,
    );
  });

  it("stores the avatar without its metadata, under the testimonial's id", async () => {
    const d = deps();
    const res = await handleTestimonialSubmit(
      post(body(fields, { bytes: PNG, name: "me.svg", type: "image/svg+xml" })),
      d,
    );
    expect(res.status).toBe(201);
    const [found, id, avatar] = vi.mocked(d.putAvatar).mock.calls[0] as unknown as [
      Collection,
      string,
      { bytes: Uint8Array; contentType: string },
    ];
    expect([found, id, avatar.contentType]).toEqual([collection, "t-1", "image/png"]);
    expect(Buffer.from(avatar.bytes).includes(Buffer.from("GPS"))).toBe(false);
    expect(d.save).toHaveBeenCalledWith("acme", "t-1", expect.anything(), {
      contentType: "image/png",
      size: avatar.bytes.byteLength,
    });
    expect(d.removeAvatar).not.toHaveBeenCalled();
  });

  it("takes an empty file input as no avatar", async () => {
    const d = deps();
    const res = await handleTestimonialSubmit(
      post(body(fields, { bytes: new Uint8Array(), name: "", type: "application/octet-stream" })),
      d,
    );
    expect(res.status).toBe(201);
    expect(d.save).toHaveBeenCalledWith("acme", "t-1", expect.anything(), null);
  });

  it("refuses another site, an unknown host and too many at once, before reading the body", async () => {
    const limited = deps({ allow: vi.fn(async () => false) });
    expect(
      (
        await handleTestimonialSubmit(
          post(body(fields), { origin: "https://evil.example" }),
          limited,
        )
      ).status,
    ).toBe(403);
    expect(
      (await handleTestimonialSubmit(post(body(fields), { host: "papertwig.link" }), limited))
        .status,
    ).toBe(404);
    expect(await json(await handleTestimonialSubmit(post(body(fields)), limited))).toMatchObject({
      status: 429,
      body: { ok: false, message: TESTIMONIAL_ERRORS.tooMany },
    });
    expect(limited.verify).not.toHaveBeenCalled();
    expect(limited.save).not.toHaveBeenCalled();
  });

  it("needs consent, and says which fields are wrong", async () => {
    const d = deps();
    const { consent: _, ...rest } = fields;
    const res = await json(
      await handleTestimonialSubmit(post(body({ ...rest, rating: "9", name: " " })), d),
    );
    expect(res.status).toBe(400);
    expect(res.body.problems).toEqual({
      consent: TESTIMONIAL_ERRORS.consent,
      rating: TESTIMONIAL_ERRORS.rating,
      name: TESTIMONIAL_ERRORS.name,
    });
    expect(d.verify).not.toHaveBeenCalled();
    expect(d.save).not.toHaveBeenCalled();
  });

  it("refuses an SVG, HTML or a GIF avatar whatever it is called, before storing anything", async () => {
    for (const [content, name] of [
      ['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', "me.png"],
      ["<!doctype html><script>alert(1)</script>", "me.jpg"],
      ["GIF89a\u0001\u0000\u0001\u0000", "me.webp"],
    ] as const) {
      const d = deps();
      const res = await json(
        await handleTestimonialSubmit(
          post(body(fields, { bytes: enc.encode(content), name, type: "image/png" })),
          d,
        ),
      );
      expect(res).toMatchObject({
        status: 400,
        body: { problems: { avatar: TESTIMONIAL_ERRORS.avatarType } },
      });
      expect(d.putAvatar).not.toHaveBeenCalled();
    }
  });

  it("refuses a body past the cap, declared or not, and one that is not form data", async () => {
    const d = deps();
    const big = new Uint8Array(SUBMIT_TESTIMONIAL_BODY_BYTES + 1);
    big.set(PNG);
    const res = await handleTestimonialSubmit(
      post(body(fields, { bytes: big, name: "a.png", type: "image/png" })),
      d,
    );
    expect(res.status).toBe(413);
    const declared = post(body(fields), {
      "content-length": String(SUBMIT_TESTIMONIAL_BODY_BYTES + 1),
    });
    expect((await handleTestimonialSubmit(declared, d)).status).toBe(413);
    const asJson = post(JSON.stringify(fields), { "content-type": "application/json" });
    expect((await handleTestimonialSubmit(asJson, d)).status).toBe(400);
    expect(d.putAvatar).not.toHaveBeenCalled();
  });

  it("fails the human check, and answers a filled honeypot as success without storing", async () => {
    const failed = deps({
      verify: vi.fn(async () => ({ ok: false, reason: "rejected" }) as const),
    });
    expect((await handleTestimonialSubmit(post(body(fields)), failed)).status).toBe(403);
    const bot = deps();
    expect(
      (await handleTestimonialSubmit(post(body({ ...fields, website: "spam" })), bot)).status,
    ).toBe(201);
    expect(bot.find).not.toHaveBeenCalled();
    expect(bot.save).not.toHaveBeenCalled();
  });

  it("stores nothing while the form is off or the project locked", async () => {
    const off = deps({ find: vi.fn(async () => null) });
    expect(
      (
        await handleTestimonialSubmit(
          post(body(fields, { bytes: PNG, name: "a.png", type: "image/png" })),
          off,
        )
      ).status,
    ).toBe(404);
    const locked = deps({ find: vi.fn(async () => ({ ...collection, state: "locked" as const })) });
    expect((await handleTestimonialSubmit(post(body(fields)), locked)).status).toBe(403);
    expect(off.putAvatar).not.toHaveBeenCalled();
    expect(locked.save).not.toHaveBeenCalled();
  });

  it("removes the stored avatar when the row is not saved: full, closed, a repeat or an error", async () => {
    const avatar = { bytes: PNG, name: "a.png", type: "image/png" };
    const full = deps({
      save: vi.fn(async () => ({ ok: false as const, error: "full" as const })),
    });
    expect(
      await json(await handleTestimonialSubmit(post(body(fields, avatar)), full)),
    ).toMatchObject({
      status: 403,
      body: { message: TESTIMONIAL_ERRORS.closed },
    });
    expect(full.removeAvatar).toHaveBeenCalledWith(collection, "t-1");

    const repeat = deps({ save: vi.fn(async () => ({ ok: true as const, stored: false })) });
    expect((await handleTestimonialSubmit(post(body(fields, avatar)), repeat)).status).toBe(201);
    expect(repeat.removeAvatar).toHaveBeenCalledWith(collection, "t-1");

    const broken = deps({ save: vi.fn(async () => Promise.reject(new Error("db down"))) });
    await expect(handleTestimonialSubmit(post(body(fields, avatar)), broken)).rejects.toThrow(
      "db down",
    );
    expect(broken.removeAvatar).toHaveBeenCalledWith(collection, "t-1");
  });

  it("keeps the email they paid with once they confirmed it, and has the payment looked up", async () => {
    const asking = { ...collection, asksEmail: true };
    const paid = { ...fields, email: " Ada@Example.com ", emailId: KEY };
    const d = deps({ find: async () => asking });
    expect((await handleTestimonialSubmit(post(body(paid)), d)).status).toBe(201);
    expect(d.isConfirmed).toHaveBeenCalledWith(asking, KEY, "ada@example.com");
    expect(d.save).toHaveBeenCalledWith(
      "acme",
      "t-1",
      expect.objectContaining({ email: "ada@example.com" }),
      null,
    );
    expect(d.nudgePurchases).toHaveBeenCalledOnce();

    const none = deps({ find: async () => asking });
    expect((await handleTestimonialSubmit(post(body(fields)), none)).status).toBe(201);
    expect(none.isConfirmed).not.toHaveBeenCalled();
    expect(none.nudgePurchases).not.toHaveBeenCalled();
  });

  it("takes an invited customer's own email without a code, but no other", async () => {
    const asking = { ...collection, asksEmail: true };
    const ada = { id: KEY, email: "ada@example.com", projectName: "Acme" };
    const send = { ...fields, invite: KEY, inviteToken: "signed" };
    const invited = () => deps({ find: async () => asking, invited: vi.fn(async () => ada) });
    const own = invited();
    const res = await handleTestimonialSubmit(
      post(body({ ...send, email: "Ada@example.com" })),
      own,
    );
    expect(res.status).toBe(201);
    expect(own.invited).toHaveBeenCalledWith("acme", KEY, "signed");
    expect(own.isConfirmed).not.toHaveBeenCalled();
    expect(own.save).toHaveBeenCalledWith(
      "acme",
      "t-1",
      expect.objectContaining({ email: "ada@example.com", inviteId: KEY }),
      null,
    );
    // Without an email it still counts as the reply.
    const quiet = invited();
    expect((await handleTestimonialSubmit(post(body(send)), quiet)).status).toBe(201);
    expect(quiet.save).toHaveBeenCalledWith(
      "acme",
      "t-1",
      expect.objectContaining({ email: "", inviteId: KEY }),
      null,
    );
    // Someone else's address, or a link we didn't sign, needs its code.
    const refused = [
      [invited(), "grace@example.com"],
      [deps({ find: async () => asking }), "ada@example.com"],
    ] as const;
    for (const [d, email] of refused) {
      const answer = await handleTestimonialSubmit(post(body({ ...send, email })), d);
      expect(answer.status).toBe(400);
      expect(d.save).not.toHaveBeenCalled();
    }
  });

  it("refuses an email nobody confirmed, and drops one the page doesn't ask for", async () => {
    const asking = { ...collection, asksEmail: true };
    for (const [emailId, confirmed] of [
      ["", true],
      [KEY, false],
    ] as const) {
      const d = deps({ find: async () => asking, isConfirmed: async () => confirmed });
      const res = await json(
        await handleTestimonialSubmit(
          post(body({ ...fields, email: "ada@example.com", emailId })),
          d,
        ),
      );
      expect(res).toMatchObject({
        status: 400,
        body: { problems: { email: TESTIMONIAL_ERRORS.emailCode } },
      });
      expect(d.save).not.toHaveBeenCalled();
    }
    const off = deps();
    const sent = body({ ...fields, email: "ada@example.com", emailId: KEY });
    expect((await handleTestimonialSubmit(post(sent), off)).status).toBe(201);
    expect(off.save).toHaveBeenCalledWith(
      "acme",
      "t-1",
      expect.objectContaining({ email: "" }),
      null,
    );
    expect(off.nudgePurchases).not.toHaveBeenCalled();
  });
});
