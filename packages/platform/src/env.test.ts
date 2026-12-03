import { describe, expect, it } from "vitest";
import { z } from "zod";
import { parseEnv } from "./env.ts";

const schema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  OTHER: z.string().min(1),
});
const secret = "postgres://user:hunter2-secret@db.example.com:5432/app";

describe("parseEnv", () => {
  it("returns typed values when valid", () => {
    const result = parseEnv(schema, { DATABASE_URL: secret, OTHER: "x" });
    expect(result).toEqual({ ok: true, env: { DATABASE_URL: secret, OTHER: "x" } });
  });

  it("drops variables the schema does not name", () => {
    const result = parseEnv(schema, { DATABASE_URL: secret, OTHER: "x", HOME: "/home/me" });
    expect(result.ok && Object.keys(result.env)).toEqual(["DATABASE_URL", "OTHER"]);
  });

  it("names a missing variable", () => {
    const result = parseEnv(schema, { OTHER: "x" });
    expect(result).toEqual({
      ok: false,
      error: "Missing or invalid environment variables: DATABASE_URL",
    });
  });

  it("treats an empty string as missing", () => {
    const result = parseEnv(schema, { DATABASE_URL: "", OTHER: "" });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain("DATABASE_URL, OTHER");
  });

  it("rejects a malformed or wrong-scheme URL", () => {
    expect(parseEnv(schema, { DATABASE_URL: "not a url", OTHER: "x" }).ok).toBe(false);
    expect(parseEnv(schema, { DATABASE_URL: "https://example.com", OTHER: "x" }).ok).toBe(false);
  });

  it("never puts a value in the error", () => {
    const result = parseEnv(schema, { DATABASE_URL: `${secret} broken`, OTHER: "" });
    expect(result.ok).toBe(false);
    const error = result.ok ? "" : result.error;
    expect(error).not.toContain("hunter2");
    expect(error).not.toContain("db.example.com");
  });
});
