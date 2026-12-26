import { describe, expect, it, vi } from "vitest";
import {
  ancestorsFor,
  embedAncestors,
  embedSlug,
  wallEmbedAncestors,
  wallEmbedSlug,
} from "./embed-policy.ts";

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
  it("lets any site frame the drawer, roadmap and changelog, without a form lookup", async () => {
    const forms = vi.fn(async () => "'none'");
    for (const slug of ["feedback", "roadmap", "changelog"]) {
      expect(embedSlug(`/embed/${slug}`)).toBe(slug);
      expect(await ancestorsFor(slug, forms)).toBe("*");
    }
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

describe("wall embeds (slice 7)", () => {
  it("reads the wall from /embed/testimonials/<wall> only; no form embed path is one", () => {
    expect(wallEmbedSlug("/embed/testimonials/home")).toBe("home");
    for (const path of [
      "/embed/testimonials/",
      "/embed/testimonials",
      "/embed/testimonials/a/b",
      "/testimonials/home",
      "/embed/home",
    ]) {
      expect(wallEmbedSlug(path), path).toBeNull();
    }
    // Deeper than a form's embed, so it never reads as one.
    expect(embedSlug("/embed/testimonials/home")).toBeNull();
  });

  it("lets the wall's sites frame it, any site when none, none when locked, gone or failing", async () => {
    const onError = vi.fn();
    const wall =
      (sites: string[], state: "open" | "locked" = "open") =>
      async () => ({
        snapshot: { sites, state },
      });
    expect(await wallEmbedAncestors(wall([]), onError)).toBe("*");
    expect(
      await wallEmbedAncestors(wall(["https://example.com", "https://*.acme.io"]), onError),
    ).toBe("https://example.com https://*.acme.io");
    expect(await wallEmbedAncestors(wall([], "locked"), onError)).toBe("'none'");
    expect(await wallEmbedAncestors(async () => null, onError)).toBe("'none'");
    expect(onError).not.toHaveBeenCalled();
    const boom = async () => {
      throw new Error("kv down");
    };
    expect(await wallEmbedAncestors(boom, onError)).toBe("'none'");
    expect(onError).toHaveBeenCalledTimes(1);
  });
});
