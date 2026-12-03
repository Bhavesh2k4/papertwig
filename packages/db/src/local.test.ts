import { describe, expect, it } from "vitest";
import { assertLocalDatabaseUrl, isLocalDatabaseUrl } from "./local.ts";

describe("isLocalDatabaseUrl", () => {
  it("accepts loopback hosts", () => {
    expect(isLocalDatabaseUrl("postgres://u:p@localhost:5434/papertwig")).toBe(true);
    expect(isLocalDatabaseUrl("postgresql://u:p@127.0.0.1:5434/papertwig")).toBe(true);
    expect(isLocalDatabaseUrl("postgres://u:p@[::1]:5434/papertwig")).toBe(true);
  });

  it("rejects remote and look-alike hosts", () => {
    expect(isLocalDatabaseUrl("postgres://u:p@ep-x.ap-southeast-1.aws.neon.tech/db")).toBe(false);
    expect(isLocalDatabaseUrl("postgres://u:p@localhost.evil.com/db")).toBe(false);
    expect(isLocalDatabaseUrl("postgres://u:p@127.0.0.2/db")).toBe(false);
    expect(isLocalDatabaseUrl("postgres://localhost@db.example.com/db")).toBe(false);
  });

  it("rejects a malformed URL", () => {
    expect(isLocalDatabaseUrl("localhost")).toBe(false);
    expect(isLocalDatabaseUrl("")).toBe(false);
  });

  it("assert throws without echoing the URL", () => {
    const url = "postgres://u:secret-pw@db.example.com/db";
    expect(() => assertLocalDatabaseUrl(url)).toThrow(/^Refusing to run/);
    expect(() => assertLocalDatabaseUrl(url)).not.toThrow(/secret-pw/);
  });
});
