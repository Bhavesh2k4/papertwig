import { parsePagesUrl } from "@papertwig/core/pages-url";
import type { LiveForm } from "@papertwig/db/public-form";
import { describe, expect, it, vi } from "vitest";
import { type LoadDeps, loadLiveForm } from "./live-form.ts";

const site = parsePagesUrl("https://{project}.papertwig.link");
if (!site) throw new Error("bad setting");

const live: LiveForm = {
  workspaceId: "ws",
  formId: "f",
  name: "Wait list",
  versionId: "v2",
  number: 2,
  passwordHash: null,
  olderProjects: 0,
};
const def = { layout: "single", questions: [] };

function deps(over: Partial<LoadDeps> = {}) {
  return {
    findLive: vi.fn(async () => live),
    readFromKv: vi.fn(async (): Promise<unknown> => def),
    readFromDb: vi.fn(async (): Promise<unknown> => def),
    ...over,
  };
}

describe("loadLiveForm", () => {
  it("reads the live version from KV, after asking Postgres which version is live", async () => {
    const d = deps();
    const loaded = await loadLiveForm(site, "acme.papertwig.link", "wait-list", d);
    expect(loaded).toEqual({
      workspaceId: "ws",
      formId: "f",
      name: "Wait list",
      definition: def,
      versionId: "v2",
      passwordHash: null,
      olderProjects: 0,
      source: "kv",
    });
    expect(d.findLive).toHaveBeenCalledWith("acme", "wait-list");
    expect(d.readFromKv).toHaveBeenCalledWith("v2");
    expect(d.readFromDb).not.toHaveBeenCalled();
  });

  it("falls back to Postgres when KV has no copy", async () => {
    const d = deps({ readFromKv: vi.fn(async () => null) });
    const loaded = await loadLiveForm(site, "acme.papertwig.link", "wait-list", d);
    expect(loaded?.source).toBe("db");
    expect(d.readFromDb).toHaveBeenCalledWith(live);
  });

  it("is not found for an unpublished or deleted form, even with a copy in KV", async () => {
    const d = deps({ findLive: vi.fn(async () => null) });
    expect(await loadLiveForm(site, "acme.papertwig.link", "wait-list", d)).toBeNull();
    expect(d.readFromKv).not.toHaveBeenCalled();
  });

  it("does not ask the database about other hosts or bad paths", async () => {
    const d = deps();
    for (const [host, slug] of [
      [null, "wait-list"],
      ["acme.evil.test", "wait-list"],
      ["acme--preview.papertwig.link", "wait-list"],
      ["www.papertwig.link", "wait-list"],
      ["acme.papertwig.link", "Wait-List"],
      ["acme.papertwig.link", "a--b"],
      ["acme.papertwig.link", "x".repeat(61)],
    ] as const) {
      expect(await loadLiveForm(site, host, slug, d)).toBeNull();
    }
    expect(d.findLive).not.toHaveBeenCalled();
  });

  it("fails loudly when a live version has no definition anywhere", async () => {
    const d = deps({ readFromKv: vi.fn(async () => null), readFromDb: vi.fn(async () => null) });
    await expect(loadLiveForm(site, "acme.papertwig.link", "wait-list", d)).rejects.toThrow();
  });
});
