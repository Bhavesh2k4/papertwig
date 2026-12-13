import { describe, expect, it } from "vitest";
import { bundleResponse, loaderStub, stubResponse } from "./loader.ts";

const current = { file: "0123456789ab.js", code: "(function(){})();" };

describe("the loader's addresses", () => {
  it("/w.js points at the current build, from its own script's address", async () => {
    const res = stubResponse(current.file);
    expect(res.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("public, max-age=300");
    const body = await res.text();
    expect(body).toBe(loaderStub(current.file));
    expect(body).toContain('new URL("/w/0123456789ab.js",c.src)');
    expect(body).toContain("try{");
  });

  it("serves the current build for a year under its own name", async () => {
    const res = bundleResponse("0123456789ab.js", current);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(res.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
    expect(await res.text()).toBe(current.code);
  });

  it("any other name is 404 and not cached", async () => {
    for (const name of ["ffffffffffff.js", "0123456789ab", "", "../w.js"]) {
      const res = bundleResponse(name, current);
      expect(res.status, name).toBe(404);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
  });
});
