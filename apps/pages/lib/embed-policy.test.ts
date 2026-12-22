import { describe, expect, it, vi } from "vitest";
import { ancestorsFor, embedAncestors, embedSlug } from "./embed-policy.ts";

const form = (settings?: Record<string, unknown>) => async () => ({
  definition: settings ? { settings } : {},
});

describe("embedSlug", () => {
  it("reads the form from /embed/<form> only", () => {
    expect(embedSlug("/embed/waitlist")).toBe("waitlist");
    expect(embedSlug("/embed/wait%2Dlist")).toBe("wait-list");
    for (const path of [
      "/embed/",
      "/embed",
      "/embed/a/b",
      "/embed/%E0%A4%A",
      "/waitlist",
      "/x/embed/a",
    ]) {
      expect(embedSlug(path), path).toBeNull();
    }
  });
});

describe("ancestorsFor", () => {
  it("lets any site frame the launcher's drawer, without a form lookup", async () => {
    const forms = vi.fn(async () => "'none'");
    expect(embedSlug("/embed/feedback")).toBe("feedback");
    expect(await ancestorsFor("feedback", forms)).toBe("*");
    expect(forms).not.toHaveBeenCalled();
  });

  it("asks the form's sites for any other slug", async () => {
    const forms = vi.fn(async () => "https://example.com");
    expect(await ancestorsFor("waitlist", forms)).toBe("https://example.com");
    expect(forms).toHaveBeenCalledWith("waitlist");
  });
});

describe("embedAncestors", () => {
  const onError = vi.fn();

  it("lets any site frame a form whose owner lists no sites", async () => {
    expect(await embedAncestors(form(), onError)).toBe("*");
    expect(await embedAncestors(form({ embedSites: [] }), onError)).toBe("*");
  });

  it("lets only the listed sites frame it", async () => {
    expect(
      await embedAncestors(form({ embedSites: ["example.com", "*.shop.example"] }), onError),
    ).toBe("https://example.com https://*.shop.example");
  });

  it("lets no site frame an unknown form, a bad stored list or a failed read", async () => {
    expect(await embedAncestors(async () => null, onError)).toBe("'none'");
    expect(await embedAncestors(form({ embedSites: "example.com" }), onError)).toBe("'none'");
    expect(await embedAncestors(form({ embedSites: [1] }), onError)).toBe("'none'");
    expect(await embedAncestors(form({ embedSites: ["x; script-src *"] }), onError)).toBe("'none'");
    expect(onError).not.toHaveBeenCalled();
    const boom = new Error("database down");
    expect(
      await embedAncestors(async () => {
        throw boom;
      }, onError),
    ).toBe("'none'");
    expect(onError).toHaveBeenCalledWith(boom);
  });
});
