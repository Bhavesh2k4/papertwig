import { type PagesSite, parsePagesUrl } from "@papertwig/core/pages-url";
import type { WallSnapshot } from "@papertwig/core/testimonial-wall";
import { describe, expect, it, vi } from "vitest";
import { loadWall, type WallDeps } from "./wall.ts";

const parsed = parsePagesUrl("https://{project}.papertwig.link");
if (!parsed) throw new Error("bad setting");
const site: PagesSite = parsed;

const snapshot: WallSnapshot = {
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
  cards: [],
};

function deps(kv: unknown, db: { wallId: string; snapshot: WallSnapshot } | null = null) {
  return {
    readFromKv: vi.fn(async () => kv),
    readFromDb: vi.fn(async () => db),
    rebuild: vi.fn(async () => {}),
  } satisfies WallDeps;
}

describe("loadWall", () => {
  it("reads the KV copy only, with no database query", async () => {
    const d = deps(snapshot);
    expect(await loadWall(site, "acme.papertwig.link", "home", d)).toEqual({
      projectSlug: "acme",
      wallSlug: "home",
      snapshot,
      source: "kv",
    });
    expect(d.readFromKv).toHaveBeenCalledWith("acme", "home");
    expect(d.readFromDb).not.toHaveBeenCalled();
    expect(d.rebuild).not.toHaveBeenCalled();
  });

  it("without a copy (or another format), reads the database once and queues a rebuild", async () => {
    for (const kv of [
      null,
      { v: 0, cards: [] },
      { ...snapshot, v: 1 },
      { ...snapshot, sites: "x" },
    ]) {
      const d = deps(kv, { wallId: "w", snapshot });
      expect(await loadWall(site, "acme.papertwig.link", "home", d)).toMatchObject({
        source: "db",
      });
      expect(d.readFromDb).toHaveBeenCalledWith("acme", "home");
      expect(d.rebuild).toHaveBeenCalledWith("w");
    }
  });

  it("is null for no project, no such wall, or a path that is no wall slug", async () => {
    const d = deps(null);
    expect(await loadWall(site, "papertwig.link", "home", d)).toBeNull();
    expect(await loadWall(site, null, "home", d)).toBeNull();
    for (const bad of ["Home", "a--b", "-a", "a/b", "", "x".repeat(41), "../x"]) {
      expect(await loadWall(site, "acme.papertwig.link", bad, d)).toBeNull();
    }
    expect(d.readFromKv).not.toHaveBeenCalled();
    expect(await loadWall(site, "acme.papertwig.link", "home", d)).toBeNull();
    expect(d.rebuild).not.toHaveBeenCalled();
  });
});
