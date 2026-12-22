import { ADD_TESTIMONIAL_ERRORS, SUBMIT_TESTIMONIAL_BODY_BYTES } from "@papertwig/core/testimonial";
import { IMPORT_BODY_BYTES, IMPORT_ERRORS } from "@papertwig/core/testimonial-import";
import { describe, expect, it, vi } from "vitest";
import {
  handleAddTestimonial,
  handleImportTestimonials,
  type OwnerTestimonialDeps,
} from "./testimonial-add.ts";

const ORIGIN = "https://app.papertwig.test";
const KEY = "0190a000-0000-7000-8000-000000000001";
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
  rating: "5",
  text: "Saved us hours",
  name: "Grace Hopper",
  role: "",
  permission: "yes",
  submitKey: KEY,
};

function deps(over: Partial<OwnerTestimonialDeps> = {}) {
  let n = 0;
  return {
    origin: ORIGIN,
    newId: () => `t-${++n}`,
    putAvatar: vi.fn(async () => {}),
    removeAvatar: vi.fn(async () => {}),
    add: vi.fn<OwnerTestimonialDeps["add"]>(async (rows) => ({ ok: true, stored: rows.length })),
    ...over,
  };
}

function form(
  values: Record<string, string>,
  file?: { name: string; bytes: Uint8Array; field: string },
) {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  if (file) f.set(file.field, new File([file.bytes.slice()], file.name));
  return f;
}

function post(body: FormData | string, headers: Record<string, string> = {}) {
  return new Request(`${ORIGIN}/api/projects/p/testimonials`, {
    method: "POST",
    headers: { origin: ORIGIN, ...headers },
    body,
  });
}

async function json(res: Response) {
  return {
    status: res.status,
    body: (await res.json()) as {
      ok: boolean;
      message?: string;
      problems?: unknown;
      stored?: number;
    },
    cache: res.headers.get("cache-control"),
  };
}

describe("adding a testimonial by hand", () => {
  it("stores it with the photo, its metadata gone, and is never cached", async () => {
    const d = deps();
    const res = await json(
      await handleAddTestimonial(
        post(form({ ...fields, role: " CTO " }, { field: "avatar", name: "me.png", bytes: PNG })),
        d,
      ),
    );
    expect(res).toEqual({ status: 201, body: { ok: true }, cache: "no-store" });
    expect(d.putAvatar).toHaveBeenCalledOnce();
    const call = vi.mocked(d.putAvatar).mock.calls[0];
    if (!call) throw new Error("no avatar stored");
    const [id, avatar] = call;
    expect(id).toBe("t-1");
    expect(avatar.contentType).toBe("image/png");
    expect(new TextDecoder().decode(avatar.bytes)).not.toContain("GPS");
    expect(d.add).toHaveBeenCalledWith(
      [
        {
          id: "t-1",
          rating: 5,
          text: "Saved us hours",
          name: "Grace Hopper",
          role: "CTO",
          video: null,
          avatar: { contentType: "image/png", size: avatar.bytes.byteLength },
        },
      ],
      { source: "manual", key: KEY },
    );
    expect(d.removeAvatar).not.toHaveBeenCalled();
  });

  it("keeps a Loom or YouTube video as its provider and id, and refuses another site", async () => {
    const d = deps();
    const id = "e5b8c04bca094dd8a5507925ab887002";
    const video = `https://www.loom.com/share/Our-onboarding-${id}?sid=abc`;
    expect((await handleAddTestimonial(post(form({ ...fields, video })), d)).status).toBe(201);
    expect(vi.mocked(d.add).mock.calls[0]?.[0][0]?.video).toEqual({ provider: "loom", id });
    const bad = deps();
    const res = await json(
      await handleAddTestimonial(
        post(form({ ...fields, video: "https://loom.com.evil.example/share/x" })),
        bad,
      ),
    );
    expect(res.status).toBe(400);
    expect(res.body.problems).toEqual({ video: ADD_TESTIMONIAL_ERRORS.video });
    expect(bad.add).not.toHaveBeenCalled();
  });

  it("needs the permission tick, and stores nothing without it", async () => {
    const { permission: _, ...rest } = fields;
    const d = deps();
    const res = await json(await handleAddTestimonial(post(form(rest)), d));
    expect(res.status).toBe(400);
    expect(res.body.problems).toEqual({ permission: ADD_TESTIMONIAL_ERRORS.permission });
    expect(d.add).not.toHaveBeenCalled();
  });

  it("refuses another site's request before reading it", async () => {
    const d = deps();
    const res = await handleAddTestimonial(
      post(form(fields), { origin: "https://evil.example" }),
      d,
    );
    expect(res.status).toBe(403);
    expect(d.add).not.toHaveBeenCalled();
  });

  it("refuses an SVG named .png and a body over the cap, telling the owner about the photo", async () => {
    const svg = enc.encode('<svg xmlns="http://www.w3.org/2000/svg"/>');
    const d = deps();
    const bad = await json(
      await handleAddTestimonial(
        post(form(fields, { field: "avatar", name: "x.png", bytes: svg })),
        d,
      ),
    );
    expect(bad).toMatchObject({
      status: 400,
      body: { problems: { avatar: ADD_TESTIMONIAL_ERRORS.avatarType } },
    });
    const big = await handleAddTestimonial(
      post(form(fields), { "content-length": String(SUBMIT_TESTIMONIAL_BODY_BYTES + 1) }),
      d,
    );
    expect(big.status).toBe(413);
    expect(d.putAvatar).not.toHaveBeenCalled();
    expect(d.add).not.toHaveBeenCalled();
  });

  it("removes the photo when nothing is stored: a repeat, full, locked, gone or an error", async () => {
    const results = [
      { ok: true as const, stored: 0 },
      { ok: false as const, error: "full" as const, limit: 15, room: 0 },
      { ok: false as const, error: "locked" as const },
      { ok: false as const, error: "not_found" as const },
    ];
    const expected = [201, 403, 403, 404];
    for (const [i, result] of results.entries()) {
      const d = deps({ add: vi.fn(async () => result) });
      const res = await handleAddTestimonial(
        post(form(fields, { field: "avatar", name: "me.png", bytes: PNG })),
        d,
      );
      expect(res.status, result.ok ? "repeat" : result.error).toBe(expected[i]);
      expect(d.removeAvatar).toHaveBeenCalledWith("t-1");
    }
    const d = deps({
      add: vi.fn(async () => {
        throw new Error("db down");
      }),
    });
    await expect(
      handleAddTestimonial(post(form(fields, { field: "avatar", name: "me.png", bytes: PNG })), d),
    ).rejects.toThrow("db down");
    expect(d.removeAvatar).toHaveBeenCalledWith("t-1");
  });

  it("says the plan is full", async () => {
    const d = deps({
      add: vi.fn(async () => ({ ok: false as const, error: "full" as const, limit: 15, room: 0 })),
    });
    const res = await json(await handleAddTestimonial(post(form(fields)), d));
    expect(res.body.message).toContain("Your plan holds 15 testimonials");
  });
});

const importFields = { permission: "yes", importKey: KEY };
const file = (text: string) => ({ field: "file", name: "t.csv", bytes: enc.encode(text) });

describe("importing a CSV", () => {
  it("stores every row, none with a photo, under the import's key", async () => {
    const d = deps();
    const res = await json(
      await handleImportTestimonials(
        post(form(importFields, file("name,text,rating\nAda,Good,5\nGrace,Great,4\n"))),
        d,
      ),
    );
    expect(res).toEqual({ status: 201, body: { ok: true, stored: 2 }, cache: "no-store" });
    expect(d.add).toHaveBeenCalledWith(
      [
        { id: "t-1", rating: 5, text: "Good", name: "Ada", role: "", avatar: null },
        { id: "t-2", rating: 4, text: "Great", name: "Grace", role: "", avatar: null },
      ],
      { source: "import", key: KEY },
    );
  });

  it("answers a repeat as the whole file imported", async () => {
    const d = deps({ add: vi.fn(async () => ({ ok: true as const, stored: 0 })) });
    const res = await json(
      await handleImportTestimonials(
        post(form(importFields, file("name,text,rating\nAda,Good,5"))),
        d,
      ),
    );
    expect(res.body).toEqual({ ok: true, stored: 1 });
  });

  it("needs the permission tick and a file", async () => {
    const d = deps();
    const unticked = await json(
      await handleImportTestimonials(
        post(form({ importKey: KEY }, file("name,text,rating\nAda,Good,5"))),
        d,
      ),
    );
    expect(unticked).toMatchObject({
      status: 400,
      body: { message: ADD_TESTIMONIAL_ERRORS.permission },
    });
    const none = await json(await handleImportTestimonials(post(form(importFields)), d));
    expect(none).toMatchObject({ status: 400, body: { message: IMPORT_ERRORS.file } });
    expect(d.add).not.toHaveBeenCalled();
  });

  it("lists bad rows and stores nothing", async () => {
    const d = deps();
    const res = await json(
      await handleImportTestimonials(
        post(form(importFields, file("name,text,rating\nAda,Good,5\nGrace,Great,9"))),
        d,
      ),
    );
    expect(res).toMatchObject({
      status: 400,
      body: {
        ok: false,
        message: IMPORT_ERRORS.rows,
        problems: [`Row 3: ${IMPORT_ERRORS.rating}`],
      },
    });
    expect(d.add).not.toHaveBeenCalled();
  });

  it("refuses another site, a body over the cap, and a file that is not multipart", async () => {
    const d = deps();
    const csv = file("name,text,rating\nAda,Good,5");
    expect(
      (
        await handleImportTestimonials(
          post(form(importFields, csv), { origin: "https://evil.example" }),
          d,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await handleImportTestimonials(
          post(form(importFields, csv), { "content-length": String(IMPORT_BODY_BYTES + 1) }),
          d,
        )
      ).status,
    ).toBe(413);
    expect(
      (await handleImportTestimonials(post("name,text,rating", { "content-type": "text/csv" }), d))
        .status,
    ).toBe(400);
    expect(d.add).not.toHaveBeenCalled();
  });

  it("says how many fit when the file is more than the plan has room for", async () => {
    const d = deps({
      add: vi.fn(async () => ({
        ok: false as const,
        error: "full" as const,
        limit: 1000,
        room: 3,
      })),
    });
    const res = await json(
      await handleImportTestimonials(
        post(form(importFields, file("name,text,rating\nAda,Good,5"))),
        d,
      ),
    );
    expect(res).toMatchObject({ status: 403 });
    expect(res.body.message).toContain("room for 3 more");
  });
});
