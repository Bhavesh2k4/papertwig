import { unlockCookie } from "@papertwig/core/form-access";
import { checkUnlock, hashPassword } from "@papertwig/core/form-password";
import { type PagesSite, parsePagesUrl } from "@papertwig/core/pages-url";
import type { LiveForm } from "@papertwig/db/public-form";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { handleUnlock, type UnlockDeps } from "./unlock.ts";

const parsed = parsePagesUrl("https://{project}.papertwig.link");
if (!parsed) throw new Error("bad setting");
const site: PagesSite = parsed;

let live: LiveForm;
beforeAll(async () => {
  live = {
    workspaceId: "ws",
    formId: "0193b0a0-0000-7000-8000-0000000000f1",
    name: "Wait list",
    versionId: "v",
    number: 1,
    olderProjects: 0,
    passwordHash: await hashPassword("open sesame"),
  };
});

function deps(over: Partial<UnlockDeps> = {}) {
  return {
    site,
    allow: vi.fn(async () => true),
    findLive: vi.fn(async (): Promise<LiveForm | null> => live),
    ...over,
  } satisfies UnlockDeps;
}

function request(
  fields: Record<string, string>,
  { origin = "https://acme.papertwig.link", form = "apply" } = {},
) {
  return new Request(`https://acme.papertwig.link/unlock?form=${form}`, {
    method: "POST",
    headers: {
      host: "acme.papertwig.link",
      origin,
      "content-type": "application/x-www-form-urlencoded",
      "cf-connecting-ip": "203.0.113.9",
    },
    body: new URLSearchParams(fields).toString(),
  });
}

describe("handleUnlock", () => {
  it("sets this form's unlock cookie for the right password and goes back with the query", async () => {
    const d = deps();
    const res = await handleUnlock(
      request({ password: "open sesame", back: "ref=x&unlock=failed" }),
      d,
    );
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/apply?ref=x");
    expect(d.findLive).toHaveBeenCalledWith("acme", "apply");
    expect(d.allow).toHaveBeenCalledWith("unlock:203.0.113.9");
    const set = res.headers.get("set-cookie") ?? "";
    expect(set).toContain("HttpOnly");
    expect(set).toContain("Secure");
    const value = set.split(";")[0]?.split("=")[1];
    const name = unlockCookie(live.formId);
    expect(set.startsWith(`${name}=`)).toBe(true);
    expect(await checkUnlock(live.passwordHash ?? "", live.formId, value)).toBe(true);
  });

  it("sends a wrong password back with a failure marker and no cookie", async () => {
    const res = await handleUnlock(request({ password: "guess", back: "ref=x" }), deps());
    expect(res.headers.get("location")).toBe("/apply?ref=x&unlock=failed");
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("refuses a guess over the rate limit without checking it", async () => {
    const d = deps({ allow: vi.fn(async () => false) });
    const res = await handleUnlock(request({ password: "open sesame" }), d);
    expect(res.headers.get("location")).toBe("/apply?unlock=failed");
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(d.findLive).not.toHaveBeenCalled();
  });

  it("refuses a post from another site", async () => {
    const d = deps();
    const res = await handleUnlock(
      request({ password: "open sesame" }, { origin: "https://evil.example" }),
      d,
    );
    expect(res.status).toBe(404);
    expect(d.findLive).not.toHaveBeenCalled();
  });

  it("answers 404 for a bad slug or a form that is not live", async () => {
    expect((await handleUnlock(request({}, { form: "../x" }), deps())).status).toBe(404);
    const gone = deps({ findLive: vi.fn(async () => null) });
    expect((await handleUnlock(request({ password: "a" }), gone)).status).toBe(404);
  });

  it("only ever redirects to the form's own path", async () => {
    const res = await handleUnlock(
      request({ password: "guess", back: "//evil.example/x?y" }),
      deps(),
    );
    expect(res.headers.get("location")?.startsWith("/apply?")).toBe(true);
  });
});
