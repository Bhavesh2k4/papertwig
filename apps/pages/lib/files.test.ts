import { type PagesSite, parsePagesUrl } from "@papertwig/core/pages-url";
import type { ServedAvatar } from "@papertwig/db/public-testimonial";
import type { ServedFile } from "@papertwig/db/public-upload";
import { describe, expect, it, vi } from "vitest";
import {
  type AvatarDeps,
  contentDisposition,
  type FileDeps,
  handleAvatar,
  handleFile,
  handlePublicAvatar,
  PUBLIC_AVATAR_MAX_AGE,
} from "./files.ts";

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

describe("handleAvatar", () => {
  const avatar: ServedAvatar = {
    id: ID,
    workspaceId: "ws",
    projectId: "p",
    contentType: "image/jpeg",
    size: 5,
  };
  const avatarDeps = (found: ServedAvatar | null, linkOk = true) =>
    ({
      site,
      find: vi.fn(async () => found),
      checkLink: vi.fn(async () => linkOk),
      get: vi.fn(async () => ({ body: new Blob(["hello"]).stream(), size: 5 })),
    }) satisfies AvatarDeps;

  it("serves the avatar inline with a valid link, as an image that cannot run, never cached", async () => {
    const d = avatarDeps(avatar);
    const res = await handleAvatar(get(`/files/avatar/${ID}?expires=1&sig=x`), ID, d);
    expect(res.status).toBe(200);
    expect(d.find).toHaveBeenCalledWith("acme", ID);
    expect(d.checkLink).toHaveBeenCalledWith(ID, { expires: "1", sig: "x" });
    expect(Object.fromEntries(res.headers)).toMatchObject({
      "content-type": "image/jpeg",
      "content-disposition": contentDisposition("inline", "avatar.jpg"),
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; frame-ancestors 'none'; sandbox",
      "cross-origin-resource-policy": "cross-origin",
      "cache-control": "private, no-store",
    });
    expect(await res.text()).toBe("hello");
  });

  it("needs the link: none or an expired one is refused before the file is read", async () => {
    const d = avatarDeps(avatar, false);
    expect((await handleAvatar(get(`/files/avatar/${ID}`), ID, d)).status).toBe(403);
    expect(d.get).not.toHaveBeenCalled();
  });

  it("is not found on another host, for a bad id, without an avatar or without the file", async () => {
    expect(
      (await handleAvatar(get(`/files/avatar/${ID}`, "papertwig.link"), ID, avatarDeps(avatar)))
        .status,
    ).toBe(404);
    expect((await handleAvatar(get("/files/avatar/x"), "x", avatarDeps(avatar))).status).toBe(404);
    expect((await handleAvatar(get(`/files/avatar/${ID}`), ID, avatarDeps(null))).status).toBe(404);
    const missing = { ...avatarDeps(avatar), get: vi.fn(async () => null) };
    expect(
      (await handleAvatar(get(`/files/avatar/${ID}?expires=1&sig=x`), ID, missing)).status,
    ).toBe(404);
  });
});

describe("handlePublicAvatar (slice 7)", () => {
  const avatar: ServedAvatar = {
    id: ID,
    workspaceId: "ws",
    projectId: "p",
    contentType: "image/png",
    size: 5,
  };
  const publicDeps = (found: ServedAvatar | null) => ({
    site,
    find: vi.fn(async () => found),
    get: vi.fn(async () => ({ body: new Blob(["hello"]).stream(), size: 5 })),
  });

  it("serves an approved testimonial's photo with no link, cached publicly for an hour", async () => {
    const d = publicDeps(avatar);
    const res = await handlePublicAvatar(get(`/files/testimonial/${ID}`), ID, d);
    expect(res.status).toBe(200);
    expect(d.find).toHaveBeenCalledWith("acme", ID);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe(`public, max-age=${PUBLIC_AVATAR_MAX_AGE}`);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-security-policy")).toContain("sandbox");
  });

  it("is not found for one not approved (the finder says none), a bad id or another host", async () => {
    expect(
      (await handlePublicAvatar(get(`/files/testimonial/${ID}`), ID, publicDeps(null))).status,
    ).toBe(404);
    expect(
      (await handlePublicAvatar(get("/files/testimonial/x"), "x", publicDeps(avatar))).status,
    ).toBe(404);
    expect(
      (
        await handlePublicAvatar(
          get(`/files/testimonial/${ID}`, "papertwig.link"),
          ID,
          publicDeps(avatar),
        )
      ).status,
    ).toBe(404);
    const missing = { ...publicDeps(avatar), get: vi.fn(async () => null) };
    expect((await handlePublicAvatar(get(`/files/testimonial/${ID}`), ID, missing)).status).toBe(
      404,
    );
  });
});
