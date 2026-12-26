import { BOARD_PAGE_ERRORS } from "@papertwig/core/board-page";
import { COLLECT_ERRORS } from "@papertwig/core/testimonial-collect";
import { describe, expect, it, vi } from "vitest";
import {
  type CollectLogoDeps,
  handleRemoveCollectLogo,
  handleSetCollectLogo,
} from "./collect-logo.ts";

const ORIGIN = "https://app.papertwig.test";
const enc = new TextEncoder();
// biome-ignore format: one chunk per line
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ...[0, 0, 0, 13], ...enc.encode("IHDR"), ...new Array(13).fill(0), 1, 2, 3, 4,
  ...[0, 0, 0, 7], ...enc.encode("tEXt"), ...enc.encode("GPS\0x,y"), 1, 2, 3, 4,
  ...[0, 0, 0, 0], ...enc.encode("IEND"), 1, 2, 3, 4,
]);

function deps(over: Partial<Pick<CollectLogoDeps, "plan">> = {}) {
  return {
    origin: ORIGIN,
    plan: "starter" as CollectLogoDeps["plan"],
    newId: () => "new",
    put: vi.fn<CollectLogoDeps["put"]>(async () => {}),
    remove: vi.fn<CollectLogoDeps["remove"]>(async () => {}),
    save: vi.fn<CollectLogoDeps["save"]>(async () => ({ ok: true, old: "old" })),
    ...over,
  };
}

function post(bytes: Uint8Array | null, origin = ORIGIN) {
  const body = new FormData();
  if (bytes) body.set("file", new File([bytes.slice()], "logo.svg"));
  return new Request(`${ORIGIN}/x`, { method: "POST", headers: { origin }, body });
}
const read = async (res: Response) => [res.status, (await res.json()) as unknown];

describe("the testimonial page's logo", () => {
  it("is stored by its bytes' type, without its metadata, and the old one goes", async () => {
    const d = deps();
    expect(await read(await handleSetCollectLogo(post(PNG), d))).toEqual([
      201,
      { ok: true, id: "new" },
    ]);
    expect(d.save).toHaveBeenCalledWith({ id: "new", type: "image/png" });
    expect(new TextDecoder().decode(d.put.mock.calls[0]?.[1].bytes)).not.toContain("GPS");
    expect(d.remove.mock.calls).toEqual([["old"]]);
  });

  it("is for paid plans, and only from the app's own pages", async () => {
    const free = deps({ plan: "free" });
    expect(await read(await handleSetCollectLogo(post(PNG), free))).toEqual([
      403,
      { ok: false, message: COLLECT_ERRORS.logoPlan },
    ]);
    const other = deps();
    expect((await handleSetCollectLogo(post(PNG, "https://evil.test"), other)).status).toBe(403);
    for (const d of [free, other]) {
      expect(d.put).not.toHaveBeenCalled();
      expect(d.save).not.toHaveBeenCalled();
    }
  });

  it("speaks of a picture when it is for the feedback board", async () => {
    const free = { ...deps({ plan: "free" }), errors: BOARD_PAGE_ERRORS };
    expect((await read(await handleSetCollectLogo(post(PNG), free)))[1]).toEqual({
      ok: false,
      message: BOARD_PAGE_ERRORS.logoPlan,
    });
    const gone = {
      ...deps(),
      errors: BOARD_PAGE_ERRORS,
      save: vi.fn<CollectLogoDeps["save"]>(async () => ({ ok: false })),
    };
    expect(await read(await handleSetCollectLogo(post(PNG), gone))).toEqual([
      404,
      { ok: false, message: BOARD_PAGE_ERRORS.notFound },
    ]);
    expect(gone.remove.mock.calls).toEqual([["new"]]);
  });

  it("refuses what is no picture, too big, or missing", async () => {
    const d = deps();
    const big = new Uint8Array(2 ** 20 + 1);
    big.set(PNG);
    const messages = [];
    for (const bytes of [enc.encode("<svg/>"), big, null]) {
      messages.push((await read(await handleSetCollectLogo(post(bytes), d)))[1]);
    }
    expect(messages).toEqual(
      [COLLECT_ERRORS.logoType, COLLECT_ERRORS.logoSize, COLLECT_ERRORS.invalid].map((message) => ({
        ok: false,
        message,
      })),
    );
    expect(d.put).not.toHaveBeenCalled();
  });

  it("leaves no file behind when it could not be saved", async () => {
    const gone = deps();
    gone.save.mockResolvedValue({ ok: false });
    expect((await handleSetCollectLogo(post(PNG), gone)).status).toBe(404);
    expect(gone.remove.mock.calls).toEqual([["new"]]);
    const down = deps();
    down.save.mockRejectedValue(new Error("db"));
    await expect(handleSetCollectLogo(post(PNG), down)).rejects.toThrow("db");
    expect(down.remove.mock.calls).toEqual([["new"]]);
  });

  it("is removed with its file, by the app's own pages only", async () => {
    const d = deps();
    const del = (origin: string) =>
      new Request(`${ORIGIN}/x`, { method: "DELETE", headers: { origin } });
    expect((await handleRemoveCollectLogo(del("https://evil.test"), d)).status).toBe(403);
    expect(d.save).not.toHaveBeenCalled();
    expect((await handleRemoveCollectLogo(del(ORIGIN), d)).status).toBe(204);
    expect(d.save).toHaveBeenCalledWith(null);
    expect(d.remove.mock.calls).toEqual([["old"]]);
  });
});
