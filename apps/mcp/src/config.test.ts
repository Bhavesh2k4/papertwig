import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PLANS } from "@papertwig/core/plans";
import { describe, expect, it } from "vitest";
import { readConfig } from "./config.ts";

// The Cloudflare Vite plugin refuses to serve cloudflare.config.ts and every file it
// imports, so the config writes the per-minute limits out instead of importing plans.ts;
// these keep them equal and core out of the config.
const config = readFileSync(join(import.meta.dirname, "..", "cloudflare.config.ts"), "utf8");

describe("cloudflare.config.ts", () => {
  it.each([
    ["MCP_LIMIT_STARTER", PLANS.starter.limits.mcpCallsPerMinute],
    ["MCP_LIMIT_PRO", PLANS.pro.limits.mcpCallsPerMinute],
  ])("sets %s to plans.ts mcpCallsPerMinute", (binding, limit) => {
    const block = config.slice(config.indexOf(`${binding}:`));
    expect(block).toMatch(new RegExp(`^${binding}: bindings\\.rateLimit\\(\\{`));
    expect(block.match(/simple: \{ limit: (\d+), period: 60 \}/)?.[1]).toBe(String(limit));
  });

  it("routes fetch publicly, so the token check can fetch the app's keys (error 1042)", () => {
    expect(config).toContain(
      'compatibilityFlags: ["nodejs_compat", "global_fetch_strictly_public"]',
    );
  });

  it("imports only modules the Worker does not load", () => {
    const imports = [...config.matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
    expect(imports.sort()).toEqual([
      "@papertwig/platform/resources",
      "@papertwig/platform/worker-name",
      "cf/config",
    ]);
  });
});

describe("readConfig", () => {
  const vars = {
    APP_URL: "https://papertwig.com",
    MCP_URL: "https://mcp.papertwig.com",
    MCP_SWITCH: "on",
  };

  it("derives the issuer and the one audience accepted", () => {
    expect(readConfig(vars)).toEqual({
      ok: true,
      config: {
        issuer: "https://papertwig.com/api/auth",
        resource: "https://mcp.papertwig.com/mcp",
        on: true,
      },
    });
  });

  it.each(["off", "On", "1", "", undefined])("is off unless the switch is exactly on (%s)", (s) => {
    const read = readConfig({ ...vars, MCP_SWITCH: s });
    expect(read.ok && read.config.on).toBe(false);
  });

  it("names a missing or bad variable without its value", () => {
    const read = readConfig({ ...vars, APP_URL: undefined, MCP_URL: "ftp://secret.example" });
    expect(read).toEqual({
      ok: false,
      error: "Missing or invalid environment variables: APP_URL, MCP_URL",
    });
  });
});
