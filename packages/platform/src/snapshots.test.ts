import { describe, expect, it } from "vitest";
import {
  deleteSnapshots,
  readSnapshot,
  type SnapshotStore,
  snapshotKey,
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
});
