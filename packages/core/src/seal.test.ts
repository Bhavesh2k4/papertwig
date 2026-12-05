import { describe, expect, it } from "vitest";
import { importSealKey, seal, unseal } from "./seal.ts";

const KEY_A = btoa(String.fromCharCode(...new Uint8Array(32).fill(1)));
const KEY_B = btoa(String.fromCharCode(...new Uint8Array(32).fill(2)));
const data = { email: "person@example.test", url: "https://app.example/verify?token=abc" };

describe("seal and unseal", () => {
  it("round-trips a payload and hides the plaintext", async () => {
    const key = await importSealKey(KEY_A);
    const sealed = await seal(key, "row-1", data);
    expect(JSON.stringify(sealed)).not.toContain("person@example.test");
    expect(JSON.stringify(sealed)).not.toContain("token");
    expect(await unseal(key, "row-1", sealed)).toEqual(data);
  });

  it("uses a fresh IV each time", async () => {
    const key = await importSealKey(KEY_A);
    const a = await seal(key, "row-1", data);
    const b = await seal(key, "row-1", data);
    expect(a.iv).not.toBe(b.iv);
    expect(a.ct).not.toBe(b.ct);
  });

  it("refuses a payload moved to another row", async () => {
    const key = await importSealKey(KEY_A);
    const sealed = await seal(key, "row-1", data);
    await expect(unseal(key, "row-2", sealed)).rejects.toThrow();
  });

  it("refuses a changed ciphertext", async () => {
    const key = await importSealKey(KEY_A);
    const sealed = await seal(key, "row-1", data);
    const bytes = Uint8Array.from(atob(sealed.ct), (c) => c.charCodeAt(0));
    bytes[0] = (bytes[0] ?? 0) ^ 1;
    const tampered = { ...sealed, ct: btoa(String.fromCharCode(...bytes)) };
    await expect(unseal(key, "row-1", tampered)).rejects.toThrow();
  });

  it("refuses another key", async () => {
    const sealed = await seal(await importSealKey(KEY_A), "row-1", data);
    await expect(unseal(await importSealKey(KEY_B), "row-1", sealed)).rejects.toThrow();
  });

  it("refuses a value that is not a sealed payload", async () => {
    const key = await importSealKey(KEY_A);
    await expect(unseal(key, "row-1", null)).rejects.toThrow();
    await expect(unseal(key, "row-1", data)).rejects.toThrow();
  });

  it("refuses keys that are not 32 bytes of base64", async () => {
    await expect(importSealKey(btoa("short"))).rejects.toThrow(/32 bytes/);
    await expect(importSealKey("not base64!")).rejects.toThrow(/32 bytes/);
    await expect(importSealKey("")).rejects.toThrow(/32 bytes/);
  });
});
