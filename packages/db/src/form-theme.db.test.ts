import { THEMES_PER_WORKSPACE } from "@papertwig/core/form-look";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deleteTheme, listThemes, saveTheme } from "./form-theme.ts";
import type { Db } from "./outbox.ts";
import { user } from "./schema/auth.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";

let drop: () => Promise<void>;
let client: Client;
let db: Db;

const look = { background: "#241a4d", gradient: "#0f4a55", corners: "round" } as const;

async function workspace(): Promise<WorkspaceId> {
  const id = uuidv7();
  await db
    .insert(user)
    .values({ id, name: "Test", email: `${id}@example.test`, emailVerified: true });
  return (await ensureWorkspace(db, id)).id;
}

beforeAll(async () => {
  let url: string;
  ({ url, drop } = await createTestDatabase());
  client = new Client({ connectionString: url });
  await client.connect();
  db = drizzle(client);
});

afterAll(async () => {
  await client.end();
  await drop();
});

describe("saved themes", () => {
  it("saves, lists oldest first and deletes", async () => {
    const ws = await workspace();
    const a = await saveTheme(ws, db, { name: "Launch", look });
    const b = await saveTheme(ws, db, { name: "Quiet", look: { font: "lora" } });
    expect(await listThemes(ws, db)).toEqual([a, b]);
    expect(a).toMatchObject({ name: "Launch", look });
    expect(await deleteTheme(ws, db, a?.id ?? "")).toBe(true);
    expect(await deleteTheme(ws, db, a?.id ?? "")).toBe(false);
    expect(await listThemes(ws, db)).toEqual([b]);
  });

  it("workspace A cannot read or delete B's", async () => {
    const [wsA, wsB] = [await workspace(), await workspace()];
    const theirs = await saveTheme(wsB, db, { name: "Theirs", look });
    expect(await listThemes(wsA, db)).toEqual([]);
    expect(await deleteTheme(wsA, db, theirs?.id ?? "")).toBe(false);
    expect(await listThemes(wsB, db)).toEqual([theirs]);
  });

  it("stops at the cap, each workspace on its own", async () => {
    const [full, other] = [await workspace(), await workspace()];
    for (let i = 0; i < THEMES_PER_WORKSPACE; i++)
      expect(await saveTheme(full, db, { name: `T${i}`, look })).not.toBeNull();
    expect(await saveTheme(full, db, { name: "One more", look })).toBeNull();
    expect(await saveTheme(other, db, { name: "First", look })).not.toBeNull();
  });
});
