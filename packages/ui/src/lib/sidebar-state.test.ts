import { describe, expect, it } from "vitest";
import { sidebarCookie, sidebarOpenFromCookie } from "./sidebar-state.ts";

describe("sidebar state cookie", () => {
  it("is open unless the value is exactly false", () => {
    expect(sidebarOpenFromCookie(undefined)).toBe(true);
    expect(sidebarOpenFromCookie("true")).toBe(true);
    expect(sidebarOpenFromCookie("")).toBe(true);
    expect(sidebarOpenFromCookie("garbage")).toBe(true);
    expect(sidebarOpenFromCookie("FALSE")).toBe(true);
    expect(sidebarOpenFromCookie("false")).toBe(false);
  });

  it("is scoped to the path, expires and stays same-site", () => {
    expect(sidebarCookie(false)).toBe("sidebar_state=false; Path=/; Max-Age=604800; SameSite=Lax");
  });
});
