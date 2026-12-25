import { describe, expect, it } from "vitest";
import { CheckCodeBody, hashEmailCode, newEmailCode } from "./email-code.ts";

describe("email codes", () => {
  it("are six digits, zeros in front kept", () => {
    for (let i = 0; i < 200; i++) expect(newEmailCode()).toMatch(/^\d{6}$/);
  });

  it("hash differently for another row or code", async () => {
    const hash = await hashEmailCode("a", "012345");
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashEmailCode("a", "012345")).toBe(hash);
    expect(await hashEmailCode("b", "012345")).not.toBe(hash);
    expect(await hashEmailCode("a", "012346")).not.toBe(hash);
  });

  it("refuses anything but six digits before a lookup", () => {
    const id = crypto.randomUUID();
    const ok = (code: string) => CheckCodeBody.safeParse({ versionId: id, id, code }).success;
    expect(ok("012345")).toBe(true);
    for (const bad of ["12345", "1234567", "12345a", "１２３４５６"]) expect(ok(bad)).toBe(false);
  });
});
