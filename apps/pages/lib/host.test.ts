import { describe, expect, it, vi } from "vitest";
import { isCustomHost, projectOfHost } from "./host.ts";

const site = { protocol: "https:" as const, hostSuffix: ".papertwig.link" };

describe("projectOfHost", () => {
  it("reads the pages domain without a lookup", async () => {
    const customHost = vi.fn(async () => "other");
    expect(await projectOfHost({ ...site, customHost }, "acme.papertwig.link")).toBe("acme");
    expect(customHost).not.toHaveBeenCalled();
  });

  it("looks up a custom domain, lowercased", async () => {
    const customHost = vi.fn(async (h: string) => (h === "forms.example.com" ? "acme" : null));
    expect(await projectOfHost({ ...site, customHost }, "forms.example.com")).toBe("acme");
    expect(await projectOfHost({ ...site, customHost }, "Forms.Example.COM")).toBe("acme");
    expect(await projectOfHost({ ...site, customHost }, "x.example.com")).toBeNull();
  });

  it("never looks up a host with a port, a bare domain or one of ours", async () => {
    const customHost = vi.fn(async () => "acme");
    for (const host of ["forms.example.com:8443", "example.com", "a.b.papertwig.link"]) {
      expect(await projectOfHost({ ...site, customHost }, host)).toBeNull();
    }
    expect(customHost).not.toHaveBeenCalled();
  });

  it("without a lookup knows only the pages domain", async () => {
    expect(await projectOfHost(site, "forms.example.com")).toBeNull();
  });

  it("tells a custom domain from the pages domain", () => {
    expect(isCustomHost(site, "forms.example.com")).toBe(true);
    expect(isCustomHost(site, "acme.papertwig.link")).toBe(false);
  });
});
