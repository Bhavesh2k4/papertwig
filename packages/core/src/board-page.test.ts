import { describe, expect, it } from "vitest";
import {
  type BoardPage,
  boardColours,
  boardPageOf,
  keptBoardPage,
  linkOf,
  mayUseBlocks,
  NO_BLOCKS,
  SaveBoardPage,
  shownBoardPage,
} from "./board-page.ts";
import { contrastRatio } from "./contrast.ts";

const LOGO = "0193d1a0-0000-7000-8000-000000000001";
const PICTURE = "0193d1a0-0000-7000-8000-000000000002";
const banner = {
  place: "side" as const,
  image: PICTURE,
  title: "Sponsor",
  words: "",
  url: "https://example.com",
  button: "",
};
const page: BoardPage = { ...NO_BLOCKS, logo: LOGO, colour: "#1d5fd1", banners: [banner] };
const files = { [LOGO]: "image/png", [PICTURE]: "image/webp" } as const;

describe("linkOf", () => {
  it("takes web and email addresses as people type them", () => {
    expect(linkOf(" acme.com/pricing ")).toBe("https://acme.com/pricing");
    expect(linkOf("http://acme.com")).toBe("http://acme.com");
    expect(linkOf("hi@acme.com")).toBe("mailto:hi@acme.com");
    expect(linkOf("mailto:hi@acme.com")).toBe("mailto:hi@acme.com");
  });

  it("refuses anything a browser could run, and what is no address", () => {
    for (const bad of [
      "javascript:alert(1)",
      "JavaScript:alert(1)",
      " javascript:alert(1)//acme.com",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:x",
      "file:///etc/passwd",
      "//",
      "",
      "not an address",
    ]) {
      expect(linkOf(bad), bad).toBeNull();
    }
  });
});

describe("SaveBoardPage", () => {
  const save = (over: Partial<Record<keyof BoardPage, unknown>>) =>
    SaveBoardPage.safeParse({ projectId: LOGO, page: { ...page, ...over } });

  it("takes a page with nothing on it, and one with every block", () => {
    expect(save(NO_BLOCKS).success).toBe(true);
    const links = [{ name: "Home", url: "acme.com" }];
    const full = save({ links, footer: { words: "© Acme", links } });
    expect(full.data?.page.links).toEqual([{ name: "Home", url: "https://acme.com" }]);
  });

  it("refuses too many, a banner with no title, and an address that runs", () => {
    const link = { name: "Home", url: "acme.com" };
    expect(save({ links: Array(5).fill(link) }).success).toBe(false);
    expect(save({ banners: Array(4).fill(banner) }).success).toBe(false);
    expect(save({ banners: [{ ...banner, title: " " }] }).success).toBe(false);
    expect(save({ banners: [{ ...banner, url: "javascript:alert(1)" }] }).success).toBe(false);
    expect(save({ colour: "red;}" }).success).toBe(false);
    expect(save({ banners: [{ ...banner, url: "" }] }).success).toBe(true);
  });
});

describe("keptBoardPage", () => {
  it("keeps the pictures in use and names the rest", () => {
    const { stored, unused } = keptBoardPage({ ...page, banners: [] }, files);
    expect(stored.files).toEqual({ [LOGO]: "image/png" });
    expect(unused).toEqual([PICTURE]);
    expect(boardPageOf(stored)).toEqual({ ...page, banners: [] });
  });

  it("leaves off a picture that is not this board's", () => {
    const { stored } = keptBoardPage(page, { [PICTURE]: "image/webp" });
    expect(stored.logo).toBeNull();
    expect(stored.banners[0]?.image).toBe(PICTURE);
    expect(keptBoardPage({ ...page, logo: "constructor" }, files).stored.logo).toBeNull();
  });
});

describe("the paid blocks", () => {
  it("show only on a plan that has them; the rest shows on every plan", () => {
    const stored = { ...page, files };
    expect(shownBoardPage(stored, "starter")).toEqual(page);
    expect(shownBoardPage(stored, "free")).toEqual({ ...page, logo: null, banners: [] });
    expect(shownBoardPage({ ...stored, colour: null }, "free")).toBeUndefined();
    expect(shownBoardPage(null, "pro")).toBeUndefined();
  });

  it("may be kept or taken off on Free, never added", () => {
    expect(mayUseBlocks(page, NO_BLOCKS, "free")).toBe(false);
    expect(mayUseBlocks({ ...page, logo: null }, NO_BLOCKS, "free")).toBe(false);
    expect(mayUseBlocks(page, page, "free")).toBe(true);
    expect(mayUseBlocks(NO_BLOCKS, page, "free")).toBe(true);
    expect(mayUseBlocks({ ...NO_BLOCKS, colour: "#000000" }, NO_BLOCKS, "free")).toBe(true);
    expect(mayUseBlocks(page, NO_BLOCKS, "starter")).toBe(true);
  });
});

describe("boardColours", () => {
  it("keeps the button's words and the links easy to read, whatever the colour", () => {
    for (const colour of ["#1d5fd1", "#ffff00", "#808080", "#000000", "#ffffff", "#ff6600"]) {
      const { fill, text, ink } = boardColours(colour);
      expect(contrastRatio(fill, text), colour).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(ink, "#ffffff"), colour).toBeGreaterThanOrEqual(4.5);
    }
  });
});
