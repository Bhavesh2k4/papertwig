import { readFileSync } from "node:fs";
import { join } from "node:path";
import { RESPONSE_DIGEST_CRON } from "@papertwig/core";
import { describe, expect, it } from "vitest";
import { parseCheckEvery, parseEmailCount } from "./schedule.ts";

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

  it("sets the email counts to values the Worker accepts, within Resend's free day", () => {
    const count = (name: string) => {
      const set = config.match(new RegExp(`${name}: bindings\\.text\\("([^"]*)"\\)`));
      const value = parseEmailCount(set?.[1]);
      expect(value, name).not.toBeNull();
      return Number(value);
    };
    // 100 a day for every email we send: at most half of it for ones held back, and room left
    // for sign-in links with the invites on top.
    const held = count("HELD_EMAILS_PER_HOUR") * 24;
    expect(held).toBeLessThanOrEqual(50);
    expect(held + count("INVITE_EMAILS_PER_DAY")).toBeLessThanOrEqual(80);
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
