import { type PagesSite, parsePagesUrl } from "@papertwig/core/pages-url";
import type { WallCard, WallSnapshot } from "@papertwig/core/testimonial-wall";
import type { ServedAvatar } from "@papertwig/db/public-testimonial";
import type { ServedFile } from "@papertwig/db/public-upload";
import { describe, expect, it, vi } from "vitest";
import {
  type AvatarDeps,
  contentDisposition,
  type FileDeps,
  handleAvatar,
  handleCollectLogo,
  handleFile,
  handleWallPhoto,
  WALL_PHOTO_MAX_AGE,
  type WallPhotoDeps,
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

describe("handleWallPhoto (exit gate)", () => {
  const card: WallCard = {
    id: ID,
    text: "Lovely.",
    rating: 5,
    name: "Ada",
    role: null,
    handle: null,
    avatar: "image/png",
    post: null,
    video: null,
  };
  const wall: WallSnapshot = {
    v: 2,
    wallId: "w",
    workspaceId: "ws",
    projectId: "p",
    state: "open",
    projectName: "Acme",
    name: "Home page",
    layout: "masonry",
    theme: "plain",
    badge: true,
    sites: [],
    cards: [card],
  };
  const photoDeps = (found: WallSnapshot | null) =>
    ({
      wall: vi.fn(async () => found),
      get: vi.fn(async () => ({ body: new Blob(["hello"]).stream(), size: 5 })),
    }) satisfies WallPhotoDeps;
  const url = `/files/testimonial/home/${ID}`;

  it("serves a photo on the open wall's copy with no link, cached publicly for 5 minutes", async () => {
    const d = photoDeps(wall);
    const res = await handleWallPhoto(get(url), "home", ID, d);
    expect(res.status).toBe(200);
    expect(d.wall).toHaveBeenCalledWith("acme.papertwig.link", "home");
    expect(d.get).toHaveBeenCalledWith("ws", "p", ID);
    expect(Object.fromEntries(res.headers)).toMatchObject({
      "content-type": "image/png",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; frame-ancestors 'none'; sandbox",
      "cross-origin-resource-policy": "cross-origin",
      "cache-control": `public, max-age=${WALL_PHOTO_MAX_AGE}`,
    });
    expect(WALL_PHOTO_MAX_AGE).toBe(300);
    expect(await res.text()).toBe("hello");
  });

  it("is not found off the wall, on a locked or missing wall, for initials or a bad id", async () => {
    const off = { ...wall, cards: [] };
    const locked: WallSnapshot = { ...wall, state: "locked" };
    const initials = { ...wall, cards: [{ ...card, avatar: null }] };
    for (const found of [off, locked, initials, null]) {
      const d = photoDeps(found);
      expect((await handleWallPhoto(get(url), "home", ID, d)).status).toBe(404);
      expect(d.get).not.toHaveBeenCalled();
    }
    const bad = photoDeps(wall);
    expect((await handleWallPhoto(get("/files/testimonial/home/x"), "home", "x", bad)).status).toBe(
      404,
    );
    expect(bad.wall).not.toHaveBeenCalled();
  });

  it("is not found when the stored file is missing", async () => {
    const missing = { ...photoDeps(wall), get: vi.fn(async () => null) };
    expect((await handleWallPhoto(get(url), "home", ID, missing)).status).toBe(404);
  });
});

describe("handleCollectLogo", () => {
  const logo = { workspaceId: "ws", projectId: "p", contentType: "image/webp" };
  const logoDeps = (found: typeof logo | null = logo) => ({
    site,
    appOrigin: "https://app.papertwig.com",
    find: vi.fn(async () => found),
    get: vi.fn(async () => ({ body: new Blob(["hello"]).stream(), size: 5 })),
  });

  it("serves the project's logo to anyone, as an image that cannot run", async () => {
    const d = logoDeps();
    const res = await handleCollectLogo(get(`/files/logo/${ID}`), ID, d);
    expect(res.status).toBe(200);
    expect(d.find).toHaveBeenCalledWith("acme", ID);
    expect(d.get).toHaveBeenCalledWith("ws", "p", ID);
    expect(Object.fromEntries(res.headers)).toMatchObject({
      "content-type": "image/webp",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; frame-ancestors 'none'; sandbox",
      "cross-origin-resource-policy": "cross-origin",
      "access-control-allow-origin": "https://app.papertwig.com",
      "cache-control": "public, max-age=3600",
    });
  });

  it("is not found on another host, for a bad id, or once it was replaced", async () => {
    const d = logoDeps(null);
    expect((await handleCollectLogo(get("/x", "evil.test"), ID, logoDeps())).status).toBe(404);
    expect((await handleCollectLogo(get("/x"), "../x", logoDeps())).status).toBe(404);
    expect((await handleCollectLogo(get("/x"), ID, d)).status).toBe(404);
    expect(d.get).not.toHaveBeenCalled();
  });
});
