import { describe, expect, it } from "vitest";
import {
  checkUnlock,
  hashPassword,
  SetFormPasswordInput,
  unlockToken,
  verifyPassword,
} from "./form-password.ts";

const FORM = "0193a7b2-0000-7000-8000-0000000000aa";

describe("form password", () => {
  it("verifies the right password only, with a fresh salt each time", async () => {
    const a = await hashPassword("open sesame");
    const b = await hashPassword("open sesame");
    expect(a).not.toBe(b);
    expect(a).toMatch(/^pbkdf2\$100000\$[\w-]+\$[\w-]+$/);
    expect(await verifyPassword("open sesame", a)).toBe(true);
    expect(await verifyPassword("open sesam", a)).toBe(false);
  });

  it("refuses a malformed or over-costly stored hash instead of throwing", async () => {
    expect(await verifyPassword("x", "")).toBe(false);
    expect(await verifyPassword("x", "md5$1$a$b")).toBe(false);
    expect(await verifyPassword("x", "pbkdf2$999999999$AAAA$AAAA")).toBe(false);
    expect(await verifyPassword("x", "pbkdf2$1000$!!$AAAA")).toBe(false);
  });

  it("unlocks with the cookie for this form and hash only", async () => {
    const hash = await hashPassword("secret");
    const token = await unlockToken(hash, FORM);
    expect(await checkUnlock(hash, FORM, token)).toBe(true);
    expect(await checkUnlock(hash, FORM, undefined)).toBe(false);
    expect(await checkUnlock(hash, "0193a7b2-0000-7000-8000-0000000000bb", token)).toBe(false);
    // A new password ends old unlocks.
    expect(await checkUnlock(await hashPassword("secret"), FORM, token)).toBe(false);
    expect(await checkUnlock(hash, FORM, `${token}x`)).toBe(false);
  });

  it("checks the owner's input", () => {
    expect(SetFormPasswordInput.safeParse({ id: FORM, password: "abc" }).success).toBe(false);
    expect(SetFormPasswordInput.safeParse({ id: FORM, password: "abcd" }).success).toBe(true);
    expect(SetFormPasswordInput.safeParse({ id: FORM, password: null }).success).toBe(true);
  });
});
