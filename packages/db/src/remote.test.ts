import { describe, expect, it } from "vitest";
import { checkRemoteTarget } from "./remote.ts";

const PW = "secret-pw";
const host = (endpoint: string) => `${endpoint}.c-9.eu-central-1.aws.neon.tech`;
const url = (endpoint: string, query = "sslmode=verify-full") =>
  `postgresql://neondb_owner:${PW}@${host(endpoint)}/neondb?${query}`;
const PREVIEW = "ep-jolly-darkness-bgkt7d7l";
const PRODUCTION = "ep-restless-sunset-bhfp72yh";

function errorOf(env: Record<string, string | undefined>): string {
  const result = checkRemoteTarget(env);
  if (result.ok) throw new Error("expected a refusal");
  expect(result.error).not.toContain(PW);
  return result.error;
}

describe("checkRemoteTarget", () => {
  it("accepts each target with its own database", () => {
    for (const [target, endpoint] of [
      ["preview", PREVIEW],
      ["production", PRODUCTION],
    ] as const) {
      const result = checkRemoteTarget({
        CI: "true",
        MIGRATE_TARGET: target,
        DATABASE_URL: url(endpoint),
      });
      expect(result).toMatchObject({ ok: true, target, host: host(endpoint) });
    }
  });

  it("refuses outside CI", () => {
    expect(errorOf({ MIGRATE_TARGET: "preview", DATABASE_URL: url(PREVIEW) })).toMatch(
      /only in CI/,
    );
    expect(errorOf({ CI: "1", MIGRATE_TARGET: "preview", DATABASE_URL: url(PREVIEW) })).toMatch(
      /only in CI/,
    );
  });

  it("refuses a missing or unknown target", () => {
    for (const MIGRATE_TARGET of [undefined, "", "prod", "Production", "staging"]) {
      expect(errorOf({ CI: "true", MIGRATE_TARGET, DATABASE_URL: url(PREVIEW) })).toMatch(
        /MIGRATE_TARGET/,
      );
    }
  });

  it("refuses the other environment's database (swapped secrets)", () => {
    expect(
      errorOf({ CI: "true", MIGRATE_TARGET: "preview", DATABASE_URL: url(PRODUCTION) }),
    ).toMatch(/not the preview database/);
    expect(
      errorOf({ CI: "true", MIGRATE_TARGET: "production", DATABASE_URL: url(PREVIEW) }),
    ).toMatch(/not the production database/);
  });

  it("refuses look-alike hosts", () => {
    const lookAlike = `postgresql://u:${PW}@${PREVIEW}x.c-9.eu-central-1.aws.neon.tech/db?sslmode=verify-full`;
    expect(errorOf({ CI: "true", MIGRATE_TARGET: "preview", DATABASE_URL: lookAlike })).toMatch(
      /not the preview/,
    );
  });

  it("refuses the pooler host, local hosts and weak TLS", () => {
    const env = { CI: "true", MIGRATE_TARGET: "preview" };
    expect(errorOf({ ...env, DATABASE_URL: url(`${PREVIEW}-pooler`) })).toMatch(/-pooler/);
    expect(
      errorOf({ ...env, DATABASE_URL: `postgres://u:${PW}@localhost:5434/papertwig` }),
    ).toMatch(/local/);
    expect(errorOf({ ...env, DATABASE_URL: url(PREVIEW, "sslmode=require") })).toMatch(
      /verify-full/,
    );
    expect(errorOf({ ...env, DATABASE_URL: url(PREVIEW, "") })).toMatch(/verify-full/);
  });

  it("refuses a missing, malformed or non-postgres URL", () => {
    const env = { CI: "true", MIGRATE_TARGET: "preview" };
    expect(errorOf({ ...env })).toMatch(/not set/);
    expect(errorOf({ ...env, DATABASE_URL: "not a url" })).toMatch(/valid URL/);
    expect(
      errorOf({ ...env, DATABASE_URL: `mysql://u:${PW}@${host(PREVIEW)}/db?sslmode=verify-full` }),
    ).toMatch(/postgres URL/);
  });
});
