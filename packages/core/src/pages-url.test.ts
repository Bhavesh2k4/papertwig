import { describe, expect, it } from "vitest";
import { formUrl, pagesHost, parsePagesUrl, projectFromHost } from "./pages-url.ts";

const production = parsePagesUrl("https://{project}.papertwig.link");
const preview = parsePagesUrl("https://{project}--preview.papertwig.link");
const local = parsePagesUrl("http://{project}.localhost:4302");

describe("parsePagesUrl", () => {
  it("reads the three kinds of setting", () => {
    expect(production).toEqual({ protocol: "https:", hostSuffix: ".papertwig.link" });
    expect(preview).toEqual({ protocol: "https:", hostSuffix: "--preview.papertwig.link" });
    expect(local).toEqual({ protocol: "http:", hostSuffix: ".localhost:4302" });
  });

  it("refuses anything else", () => {
    for (const value of [
      "",
      "papertwig.link",
      "https://papertwig.link",
      "https://{project}",
      "https://x.{project}.papertwig.link",
      "https://{project}.papertwig.link/",
      "https://{project}.papertwig.link/forms",
      "ftp://{project}.papertwig.link",
      "https://{project}.Papertwig.link",
      "https://{project}-preview.papertwig.link",
    ]) {
      expect(parsePagesUrl(value), value).toBeNull();
    }
  });
});

describe("projectFromHost", () => {
  if (!production || !preview || !local) throw new Error("settings did not parse");

  it("finds the project on each kind of host", () => {
    expect(projectFromHost(production, "acme.papertwig.link")).toBe("acme");
    expect(projectFromHost(production, "ACME.Papertwig.link")).toBe("acme");
    expect(projectFromHost(preview, "acme--preview.papertwig.link")).toBe("acme");
    expect(projectFromHost(local, "my-site.localhost:4302")).toBe("my-site");
  });

  it("keeps preview and production hosts apart", () => {
    expect(projectFromHost(production, "acme--preview.papertwig.link")).toBeNull();
    expect(projectFromHost(preview, "acme.papertwig.link")).toBeNull();
  });

  it("refuses other domains, depths, ports and bad or reserved slugs", () => {
    for (const host of [
      "papertwig.link",
      ".papertwig.link",
      "a.b.papertwig.link",
      "acme.papertwig.link.evil.test",
      "acme.papertwig.link:8443",
      "acmepapertwig.link",
      "acme.evil.test",
      "ab.papertwig.link",
      "-acme.papertwig.link",
      "xn--80ak6aa92e.papertwig.link",
      "www.papertwig.link",
      "api.papertwig.link",
      `${"a".repeat(41)}.papertwig.link`,
    ]) {
      expect(projectFromHost(production, host), host).toBeNull();
    }
    expect(projectFromHost(local, "acme.localhost:5174")).toBeNull();
    expect(projectFromHost(local, "acme.localhost")).toBeNull();
  });

  it("builds the addresses people see", () => {
    expect(pagesHost(preview, "acme")).toBe("acme--preview.papertwig.link");
    expect(formUrl(production, "acme", "waitlist")).toBe("https://acme.papertwig.link/waitlist");
    expect(formUrl(local, "acme", "waitlist")).toBe("http://acme.localhost:4302/waitlist");
  });
});
