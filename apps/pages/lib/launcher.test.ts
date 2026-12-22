import { describe, expect, it, vi } from "vitest";
import { launcherLatest } from "./launcher.ts";

const board = (state: string) => ({ projectSlug: "acme", snapshot: { state } });

describe("launcherLatest", () => {
  it("names the newest post's date, readable by any site for 5 minutes", async () => {
    const load = vi.fn(async () => [
      { publishedAt: "2026-12-20T10:00:00.000Z" },
      { publishedAt: "2026-12-01T10:00:00.000Z" },
    ]);
    const res = await launcherLatest(board("open"), load);
    expect(load).toHaveBeenCalledWith("acme");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ latest: "2026-12-20T10:00:00.000Z" });
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("cache-control")).toBe("public, max-age=300");
  });

  it("says null when the board has no posts", async () => {
    const res = await launcherLatest(board("open"), async () => []);
    expect(await res.json()).toEqual({ latest: null });
  });

  it("is not found for a closed or locked board, without reading posts", async () => {
    for (const b of [null, board("locked")]) {
      const load = vi.fn(async () => []);
      const res = await launcherLatest(b, load);
      expect(res.status).toBe(404);
      expect(res.headers.get("access-control-allow-origin")).toBe("*");
      expect(load).not.toHaveBeenCalled();
    }
  });
});
