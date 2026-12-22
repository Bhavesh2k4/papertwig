import { describe, expect, it } from "vitest";
import {
  avatarKey,
  deleteFiles,
  deleteFilesUnder,
  type FileStore,
  fileKey,
  formFilesPrefix,
  getFile,
  projectAvatarsPrefix,
  putFile,
} from "./files.ts";

function memoryStore(): FileStore & { keys: () => string[]; types: Map<string, string> } {
  const data = new Map<string, Uint8Array>();
  const types = new Map<string, string>();
  return {
    keys: () => [...data.keys()].sort(),
    types,
    async put(key, value, options) {
      data.set(key, value);
      types.set(key, options.httpMetadata.contentType);
    },
    async get(key) {
      const v = data.get(key);
      return v ? { body: new Blob([new Uint8Array(v)]).stream(), size: v.byteLength } : null;
    },
    async delete(keys) {
      for (const k of typeof keys === "string" ? [keys] : keys) data.delete(k);
    },
    async list({ prefix, limit = 1000 }) {
      const all = [...data.keys()].filter((k) => k.startsWith(prefix)).sort();
      return {
        objects: all.slice(0, limit).map((key) => ({ key })),
        truncated: all.length > limit,
      };
    },
  };
}

describe("files", () => {
  it("keys files by workspace, form and upload, with no other text", () => {
    expect(fileKey("ws1", "f1", "u1")).toBe("w/ws1/f/f1/u1");
    expect(formFilesPrefix("ws1", "f1")).toBe("w/ws1/f/f1/");
  });

  it("stores, reads back and deletes a file with its type", async () => {
    const store = memoryStore();
    const key = fileKey("ws", "f", "u");
    await putFile(store, key, new Uint8Array([1, 2, 3]), "image/png");
    const got = await getFile(store, key);
    expect(got?.size).toBe(3);
    expect(store.types.get(key)).toBe("image/png");
    await deleteFiles(store, [key, "missing"]);
    expect(await getFile(store, key)).toBeNull();
  });

  it("deletes a form's files page by page and leaves other forms' alone", async () => {
    const store = memoryStore();
    for (let i = 0; i < 2500; i++)
      await putFile(store, fileKey("ws", "f1", `u${i}`), new Uint8Array(1), "text/plain");
    await putFile(store, fileKey("ws", "f2", "keep"), new Uint8Array(1), "text/plain");
    await putFile(store, fileKey("other", "f1", "keep"), new Uint8Array(1), "text/plain");
    expect(await deleteFilesUnder(store, formFilesPrefix("ws", "f1"))).toBe(2500);
    expect(store.keys()).toEqual(["w/other/f/f1/keep", "w/ws/f/f2/keep"]);
    expect(await deleteFilesUnder(store, formFilesPrefix("ws", "f1"))).toBe(0);
  });

  it("deletes a project's avatars and nothing else", async () => {
    const store = memoryStore();
    await putFile(store, avatarKey("ws", "p1", "t1"), new Uint8Array(1), "image/png");
    await putFile(store, avatarKey("ws", "p2", "t2"), new Uint8Array(1), "image/png");
    await putFile(store, fileKey("ws", "p1", "u1"), new Uint8Array(1), "image/png");
    expect(avatarKey("ws", "p1", "t1")).toBe("w/ws/t/p1/t1");
    expect(await deleteFilesUnder(store, projectAvatarsPrefix("ws", "p1"))).toBe(1);
    expect(await getFile(store, avatarKey("ws", "p2", "t2"))).not.toBeNull();
    expect(await getFile(store, fileKey("ws", "p1", "u1"))).not.toBeNull();
  });

  it("refuses a prefix wider than one form or project", async () => {
    const store = memoryStore();
    for (const prefix of ["", "w/", "w/ws/", "w/ws/f/", "w/ws/f/f1", "w/ws/t/", "w/ws/x/p/"]) {
      await expect(deleteFilesUnder(store, prefix)).rejects.toThrow(/unexpected prefix/);
    }
  });
});
