import { describe, expect, it } from "vitest";
import {
  deleteBoards,
  deleteSnapshots,
  readChangelog,
  readIdeaComments,
  readSnapshot,
  type SnapshotStore,
  snapshotKey,
  writeBoard,
  writeChangelog,
  writeIdeaComments,
  writeSnapshot,
} from "./snapshots.ts";

function memoryStore(): SnapshotStore & { keys: () => string[] } {
  const data = new Map<string, string>();
  return {
    keys: () => [...data.keys()],
    async get(key) {
      const v = data.get(key);
      return v === undefined ? null : JSON.parse(v);
    },
    async put(key, value) {
      data.set(key, value);
    },
    async delete(key) {
      data.delete(key);
    },
    async list({ prefix }) {
      const keys = [...data.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name }));
      return { keys, list_complete: true };
    },
  };
}

describe("snapshots", () => {
  it("writes, reads back and deletes by version id", async () => {
    const kv = memoryStore();
    const def = { layout: "single", questions: [] };
    await writeSnapshot(kv, "v1", def);
    expect(kv.keys()).toEqual([snapshotKey("v1")]);
    expect(await readSnapshot(kv, "v1")).toEqual(def);
    expect(await readSnapshot(kv, "v2")).toBeNull();
    await deleteSnapshots(kv, ["v1", "never-written"]);
    expect(kv.keys()).toEqual([]);
    await deleteSnapshots(kv, ["v1"]);
  });

  it("keeps comments and the changelog apart; deletes comments with null, all with the board", async () => {
    const kv = memoryStore();
    await writeBoard(kv, "acme", { v: 3 });
    await writeIdeaComments(kv, "acme", "i1", { v: 1 });
    await writeIdeaComments(kv, "acme", "i2", { v: 1 });
    await writeIdeaComments(kv, "acme-two", "i3", { v: 1 });
    await writeChangelog(kv, "acme", { v: 1, posts: [] });
    expect(await readChangelog(kv, "acme")).toEqual({ v: 1, posts: [] });
    expect(await readIdeaComments(kv, "acme", "i1")).toEqual({ v: 1 });
    await writeIdeaComments(kv, "acme", "i2", null);
    expect(await readIdeaComments(kv, "acme", "i2")).toBeNull();
    await deleteBoards(kv, ["acme"]);
    // Another project whose slug starts the same keeps its own.
    expect(kv.keys()).toEqual(["comments/acme-two/i3"]);
  });
});
