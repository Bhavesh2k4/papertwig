import { readFileSync } from "node:fs";
import { join } from "node:path";
import { RESPONSE_DIGEST_CRON } from "@papertwig/core";
import { describe, expect, it } from "vitest";
import { parseCheckEvery } from "./schedule.ts";

// The Cloudflare Vite plugin refuses to serve cloudflare.config.ts and every file it
// imports, so a module both the config and the Worker import breaks `vite dev` ("Failed to
// load url ... Does the file exist?"). The config writes the digest's schedule out instead
// of importing it from core; these keep the two equal and core out of the config.
const config = readFileSync(join(import.meta.dirname, "..", "cloudflare.config.ts"), "utf8");

describe("cloudflare.config.ts", () => {
  it("schedules the daily summary at core's RESPONSE_DIGEST_CRON", () => {
    expect(config).toContain(`triggers.scheduled({ schedule: "${RESPONSE_DIGEST_CRON}" })`);
  });

  it("sets CHECK_EVERY_MINUTES to a value the Worker accepts", () => {
    const set = config.match(/CHECK_EVERY_MINUTES: bindings\.text\("([^"]*)"\)/);
    expect(set?.[1]).toBeDefined();
    expect(parseCheckEvery(set?.[1])).not.toBeNull();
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
