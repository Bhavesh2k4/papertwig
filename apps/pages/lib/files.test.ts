import { type PagesSite, parsePagesUrl } from "@papertwig/core/pages-url";
import type { ServedFile } from "@papertwig/db/public-upload";
import { describe, expect, it, vi } from "vitest";
import { contentDisposition, type FileDeps, handleFile } from "./files.ts";

const parsed = parsePagesUrl("https://{project}.papertwig.link");
if (!parsed) throw new Error("bad setting");
const site: PagesSite = parsed;

const ID = "0193b0a0-0000-7000-8000-000000000001";
const answer: ServedFile = {
  id: ID,
  workspaceId: "ws",
  formId: "f",
  purpose: "answer",
  name: "My CV.pdf",
  contentType: "application/pdf",
  size: 5,
};
const picture: ServedFile = {
  ...answer,
  purpose: "picture",
  name: "cat.png",
  contentType: "image/png",
};

function deps(file: ServedFile | null, linkOk = true) {
  return {
    site,
    appOrigin: "https://app.papertwig.com",
    find: vi.fn(async () => file),
    checkLink: vi.fn(async () => linkOk),
    get: vi.fn(async () => ({ body: new Blob(["hello"]).stream(), size: 5 })),
  } satisfies FileDeps;
}

const get = (path: string, host = "acme.papertwig.link") =>
  new Request(`https://${host}${path}`, { headers: { host } });

describe("handleFile", () => {
  it("serves a visitor's file with a valid link, as a download that cannot run", async () => {
    const d = deps(answer);
    const res = await handleFile(get(`/files/${ID}?expires=1&sig=x`), ID, d);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("hello");
    expect(d.find).toHaveBeenCalledWith("acme", ID);
    expect(d.checkLink).toHaveBeenCalledWith(ID, { expires: "1", sig: "x" });
    expect(Object.fromEntries(res.headers)).toMatchObject({
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="My CV.pdf"; filename*=UTF-8''My%20CV.pdf`,
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; frame-ancestors 'none'; sandbox",
      "cache-control": "private, no-store",
      "cross-origin-resource-policy": "same-origin",
    });
  });

  it("refuses a visitor's file without a valid link", async () => {
    const d = deps(answer, false);
    const res = await handleFile(get(`/files/${ID}`), ID, d);
    expect(res.status).toBe(403);
    expect(d.get).not.toHaveBeenCalled();
  });

  it("serves a picture-choice image to anyone, inline, still sandboxed", async () => {
    const d = deps(picture, false);
    const res = await handleFile(get(`/files/${ID}`), ID, d);
    expect(res.status).toBe(200);
    expect(d.checkLink).not.toHaveBeenCalled();
    expect(res.headers.get("content-disposition")).toMatch(/^inline;/);
    expect(res.headers.get("content-security-policy")).toBe(
      "default-src 'none'; frame-ancestors 'none'; sandbox",
    );
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("lets only the app's own pages read a picture (the QR code's logo)", async () => {
    const res = await handleFile(get(`/files/${ID}`), ID, deps(picture));
    expect(res.headers.get("access-control-allow-origin")).toBe("https://app.papertwig.com");
    expect(res.headers.get("access-control-allow-credentials")).toBeNull();
    expect(res.headers.get("cross-origin-resource-policy")).toBe("cross-origin");
  });

  it("never lets another site read a visitor's file", async () => {
    const res = await handleFile(get(`/files/${ID}?expires=1&sig=x`), ID, deps(answer));
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("sends no CORS header without APP_URL, and still serves the picture", async () => {
    const res = await handleFile(get(`/files/${ID}`), ID, { ...deps(picture), appOrigin: null });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("is not found on another host, for a bad id, or when the file is gone", async () => {
    const elsewhere = deps(answer);
    expect((await handleFile(get(`/files/${ID}`, "acme.evil.test"), ID, elsewhere)).status).toBe(
      404,
    );
    expect(elsewhere.find).not.toHaveBeenCalled();
    expect((await handleFile(get("/files/x"), "x", deps(answer))).status).toBe(404);
    expect((await handleFile(get(`/files/${ID}`), ID, deps(null))).status).toBe(404);
    const missing = { ...deps(picture), get: vi.fn(async () => null) };
    expect((await handleFile(get(`/files/${ID}`), ID, missing)).status).toBe(404);
  });
});

describe("contentDisposition", () => {
  it("keeps the full name encoded and a safe ASCII fallback", () => {
    expect(contentDisposition("attachment", 'naïve "cv".pdf')).toBe(
      `attachment; filename="na_ve _cv_.pdf"; filename*=UTF-8''na%C3%AFve%20%22cv%22.pdf`,
    );
    expect(contentDisposition("inline", "it's (1).png")).toBe(
      `inline; filename="it's (1).png"; filename*=UTF-8''it%27s%20%281%29.png`,
    );
  });
});
