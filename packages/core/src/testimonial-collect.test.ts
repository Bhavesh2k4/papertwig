import { describe, expect, it } from "vitest";
import {
  COLLECT_WORDS,
  collectConsent,
  collectLook,
  collectPageOf,
  SaveCollectPage,
  storedCollectPage,
} from "./testimonial-collect.ts";

const projectId = "0190a000-0000-7000-8000-000000000001";
const page = collectPageOf(null, "Acme");

describe("the collection page's settings", () => {
  it("asks everything in the default look until the owner changes it", () => {
    expect(page).toMatchObject({
      title: "Leave a testimonial",
      intro: "Tell others what you think of Acme.",
      asks: { role: true, photo: true, video: true },
      theme: null,
    });
  });

  it("stores only what was changed, and gives it back", () => {
    expect(storedCollectPage(page, "Acme")).toBeNull();
    const changed = {
      ...page,
      title: "How was it?",
      intro: "",
      asks: { role: true, photo: false, video: false },
      theme: "forest",
    };
    const stored = storedCollectPage(changed, "Acme");
    expect(stored).toEqual({
      title: "How was it?",
      intro: "",
      off: ["photo", "video"],
      theme: "forest",
    });
    expect(collectPageOf(stored, "Acme")).toEqual(changed);
  });

  it("never leaves the page without a title; an intro may be empty", () => {
    const stored = storedCollectPage({ ...page, title: "", thanksTitle: "", thanks: "" }, "Acme");
    expect(stored).toEqual({ thanks: "" });
    expect(collectPageOf(stored, "Acme").title).toBe("Leave a testimonial");
  });

  it("an intro nobody changed follows the project's new name", () => {
    expect(collectPageOf(storedCollectPage(page, "Acme"), "Fern").intro).toBe(
      "Tell others what you think of Fern.",
    );
  });

  it("refuses words that are too long and themes it does not have", () => {
    const ok = (over: object) =>
      SaveCollectPage.safeParse({ projectId, page: { ...page, ...over } }).success;
    expect(ok({})).toBe(true);
    expect(ok({ theme: "midnight" })).toBe(true);
    expect(ok({ theme: "neon" })).toBe(false);
    expect(ok({ title: "x".repeat(COLLECT_WORDS.title) })).toBe(true);
    expect(ok({ title: "x".repeat(COLLECT_WORDS.title + 1) })).toBe(false);
    expect(ok({ asks: { role: true, photo: true } })).toBe(false);
  });

  it("falls back to the default look for a theme it no longer has", () => {
    expect(collectLook("midnight").background).toBe("#15161b");
    expect(collectLook("gone")).toEqual({});
    expect(collectLook(null)).toEqual({});
  });

  it("asks a visitor to agree only to what they are asked for", () => {
    const agree = (role: boolean, photo: boolean, video: boolean) =>
      collectConsent("Acme", { role, photo, video });
    expect(agree(true, true, true)).toBe(
      "I agree to Acme publishing my testimonial with my name, role, photo and video.",
    );
    expect(agree(false, true, false)).toBe(
      "I agree to Acme publishing my testimonial with my name and photo.",
    );
    expect(agree(false, false, false)).toBe(
      "I agree to Acme publishing my testimonial with my name.",
    );
  });
});
