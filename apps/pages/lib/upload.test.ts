import type { FormDefinition } from "@papertwig/core";
import { type PagesSite, parsePagesUrl } from "@papertwig/core/pages-url";
import { readCapped } from "@papertwig/core/upload";
import { describe, expect, it, vi } from "vitest";
import { handleUpload, type LiveTarget, type UploadDeps } from "./upload.ts";

const parsed = parsePagesUrl("https://{project}.papertwig.link");
if (!parsed) throw new Error("bad setting");
const site: PagesSite = parsed;

const definition: FormDefinition = {
  layout: "single",
  questions: [
    {
      id: "cv",
      type: "file_upload",
      label: "CV",
      required: false,
      maxFiles: 2,
      maxFileBytes: 1024,
      kinds: ["pdf"],
    },
    { id: "sig", type: "signature", label: "Sign", required: false },
    { id: "name", type: "short_text", label: "Name", required: false },
  ],
};
const target: LiveTarget = { workspaceId: "ws", formId: "f", definition, olderProjects: 0 };

const PDF = new TextEncoder().encode("%PDF-1.7\nhello");
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
const SVG = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>");

function deps(over: Partial<UploadDeps> = {}) {
  return {
    site,
    allow: vi.fn(async () => true),
    findLive: vi.fn(async (): Promise<LiveTarget | null> => target),
    plan: vi.fn(async () => "free" as const),
    newId: () => "0193b0a0-0000-7000-8000-000000000001",
    put: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    insert: vi.fn(async () => ({ ok: true }) as const),
    ...over,
  } satisfies UploadDeps;
}

function request(
  body: Uint8Array,
  {
    host = "acme.papertwig.link",
    origin = "https://acme.papertwig.link",
    query = "form=apply&question=cv",
    name = "My%20CV.pdf",
    length = String(body.byteLength),
  }: Partial<Record<"host" | "origin" | "query" | "name" | "length", string | null>> = {},
) {
  const headers = new Headers({ "content-type": "application/octet-stream" });
  if (host) headers.set("host", host);
  if (origin) headers.set("origin", origin);
  if (name) headers.set("x-file-name", name);
  if (length !== null) headers.set("content-length", length);
  headers.set("cf-connecting-ip", "203.0.113.9");
  return new Request(`https://acme.papertwig.link/uploads?${query}`, {
    method: "POST",
    headers,
    body: new Blob([new Uint8Array(body)]),
  });
}

async function json(res: Response) {
  return { status: res.status, body: (await res.json()) as { ok: boolean; message?: string } };
}

describe("handleUpload", () => {
  it("stores a PDF and records it under the live form's workspace", async () => {
    const d = deps();
    const res = await json(await handleUpload(request(PDF), d));
    expect(res).toEqual({
      status: 201,
      body: { ok: true, id: "0193b0a0-0000-7000-8000-000000000001" },
    });
    expect(d.findLive).toHaveBeenCalledWith("acme", "apply");
    expect(d.allow).toHaveBeenCalledWith("upload:203.0.113.9");
    expect(d.put).toHaveBeenCalledWith(target, expect.any(String), PDF, "application/pdf");
    expect(d.insert).toHaveBeenCalledWith(
      "ws",
      expect.objectContaining({
        formId: "f",
        purpose: "answer",
        questionId: "cv",
        name: "My CV.pdf",
        size: PDF.byteLength,
        contentType: "application/pdf",
      }),
      1024 ** 3, // Free plan storage
    );
  });

  it("takes a PNG signature, and nothing else, for a signature question", async () => {
    const ok = await handleUpload(request(PNG, { query: "form=apply&question=sig" }), deps());
    expect(ok.status).toBe(201);
    const pdf = await handleUpload(request(PDF, { query: "form=apply&question=sig" }), deps());
    expect(pdf.status).toBe(415);
  });

  it("refuses SVG and files that are not what the question takes, whatever their name", async () => {
    for (const [bytes, name] of [
      [SVG, "cv.pdf"],
      [PNG, "cv.pdf"],
    ] as const) {
      const d = deps();
      const res = await json(await handleUpload(request(bytes, { name }), d));
      expect(res.status).toBe(415);
      expect(res.body.message).toMatch(/not accepted/);
      expect(d.put).not.toHaveBeenCalled();
    }
  });

  it("refuses requests from another site or host before doing anything", async () => {
    for (const over of [
      { origin: "https://evil.test" },
      { origin: null },
      { origin: "https://other.papertwig.link" },
      { host: "acme.evil.test", origin: "https://acme.evil.test" },
    ]) {
      const d = deps();
      const res = await handleUpload(request(PDF, over), d);
      expect([403, 404]).toContain(res.status);
      expect(d.allow).not.toHaveBeenCalled();
      expect(d.findLive).not.toHaveBeenCalled();
    }
  });

  it("refuses a file for a form whose project is beyond the plan, and stores nothing", async () => {
    const d = deps({ findLive: vi.fn(async () => ({ ...target, olderProjects: 1 })) });
    expect((await handleUpload(request(PDF), d)).status).toBe(403);
    expect(d.put).not.toHaveBeenCalled();
    expect(d.insert).not.toHaveBeenCalled();
  });

  it("refuses a bad query, a rate-limited visitor and a form that is not live", async () => {
    for (const query of [
      "form=Apply&question=cv",
      "form=apply",
      "form=apply&question=constructor",
    ]) {
      expect((await handleUpload(request(PDF, { query }), deps())).status).toBe(400);
    }
    const limited = deps({ allow: vi.fn(async () => false) });
    expect((await handleUpload(request(PDF), limited)).status).toBe(429);
    expect(limited.findLive).not.toHaveBeenCalled();
    const gone = deps({ findLive: vi.fn(async () => null) });
    expect((await handleUpload(request(PDF), gone)).status).toBe(404);
    for (const question of ["name", "nope"]) {
      const res = await handleUpload(
        request(PDF, { query: `form=apply&question=${question}` }),
        deps(),
      );
      expect(res.status).toBe(400);
    }
  });

  it("refuses files over the question's size, declared or actual", async () => {
    const big = new Uint8Array(1025).fill(0x41);
    big.set(new TextEncoder().encode("%PDF-"));
    const d = deps();
    const declared = await json(await handleUpload(request(big), d));
    expect(declared).toMatchObject({
      status: 413,
      body: { message: "Files here can be up to 1 KB." },
    });
    // A smaller Content-Length than the body: the read stops at the limit.
    const lying = await handleUpload(request(big, { length: "10" }), d);
    expect(lying.status).toBe(413);
    expect((await handleUpload(request(big, { length: null }), d)).status).toBe(411);
    expect(d.put).not.toHaveBeenCalled();
  });

  it("refuses an empty file", async () => {
    expect((await handleUpload(request(new Uint8Array()), deps())).status).toBe(400);
  });

  it("removes the stored file when the workspace is out of storage or the form went", async () => {
    for (const [error, status] of [
      ["over_storage", 413],
      ["form_not_found", 404],
    ] as const) {
      const d = deps({ insert: vi.fn(async () => ({ ok: false, error }) as const) });
      expect((await handleUpload(request(PDF), d)).status).toBe(status);
      expect(d.remove).toHaveBeenCalledWith(target, "0193b0a0-0000-7000-8000-000000000001");
    }
    const failing = deps({ insert: vi.fn(async () => Promise.reject(new Error("db down"))) });
    await expect(handleUpload(request(PDF), failing)).rejects.toThrow("db down");
    expect(failing.remove).toHaveBeenCalledOnce();
  });

  it("cleans the file name and gives it the real extension", async () => {
    const d = deps();
    await handleUpload(request(PDF, { name: encodeURIComponent("../../a‮gnp.exe") }), d);
    expect(vi.mocked(d.insert).mock.calls[0]?.[1]).toMatchObject({ name: "agnp.pdf" });
    const broken = deps();
    await handleUpload(request(PDF, { name: "%E0%A4%A" }), broken);
    expect(vi.mocked(broken.insert).mock.calls[0]?.[1]).toMatchObject({ name: "file.pdf" });
  });
});

describe("readCapped", () => {
  const stream = (...chunks: number[]) =>
    new ReadableStream<Uint8Array>({
      start(c) {
        for (const n of chunks) c.enqueue(new Uint8Array(n));
        c.close();
      },
    });

  it("joins chunks up to the limit and stops past it", async () => {
    expect(await readCapped(stream(3, 4), 7)).toHaveLength(7);
    expect(await readCapped(stream(3, 4, 1), 7)).toBe("too_big");
    expect(await readCapped(null, 7)).toHaveLength(0);
  });
});
