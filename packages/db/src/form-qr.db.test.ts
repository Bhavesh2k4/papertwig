import type { FormDefinition } from "@papertwig/core";
import { PLAIN_QR, type QrStyle } from "@papertwig/core/qr-rules";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createForm } from "./form.ts";
import { getQrStyle, saveQrStyle } from "./form-qr.ts";
import type { Db } from "./outbox.ts";
import { createProject } from "./project.ts";
import { user } from "./schema/auth.ts";
import { upload } from "./schema/upload.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { addPicture } from "./upload.ts";
import { ensureWorkspace } from "./workspace.ts";

let drop: () => Promise<void>;
let client: Client;
let db: Db;
let wsA: WorkspaceId;
let wsB: WorkspaceId;
let projectA: string;
let projectB: string;

const empty: FormDefinition = { layout: "steps", questions: [] };
const ink: QrStyle = { ...PLAIN_QR, dots: "rounded", dotColor: "#111679" };
const GB = 1024 ** 3;

async function workspace(): Promise<WorkspaceId> {
  const id = uuidv7();
  await db
    .insert(user)
    .values({ id, name: "Test", email: `${id}@example.test`, emailVerified: true });
  return (await ensureWorkspace(db, id)).id;
}

async function newProject(ws: WorkspaceId): Promise<string> {
  const r = await createProject(ws, db, "pro", { name: "Site", slug: `qr-${uuidv7().slice(-12)}` });
  if (!r.ok) throw new Error(r.error);
  return r.project.id;
}

async function make(ws: WorkspaceId, projectId: string): Promise<string> {
  const r = await createForm(ws, db, { projectId, name: "Contact", draft: empty });
  if (!r.ok) throw new Error(r.error);
  return r.id;
}

async function picture(ws: WorkspaceId, formId: string): Promise<string> {
  const id = uuidv7();
  const r = await addPicture(
    ws,
    db,
    { id, formId, name: "logo.png", size: 10, contentType: "image/png" },
    GB,
  );
  if (!r.ok) throw new Error(r.error);
  return id;
}

beforeAll(async () => {
  let url: string;
  ({ url, drop } = await createTestDatabase());
  client = new Client({ connectionString: url });
  await client.connect();
  db = drizzle(client);
  wsA = await workspace();
  wsB = await workspace();
  projectA = await newProject(wsA);
  projectB = await newProject(wsB);
});

afterAll(async () => {
  await client.end();
  await drop();
});

describe("form QR style", () => {
  it("starts empty, saves, reads back and is removed with null", async () => {
    const id = await make(wsA, projectA);
    expect(await getQrStyle(wsA, db, id)).toBeNull();
    expect(await saveQrStyle(wsA, db, id, ink)).toEqual({ ok: true });
    expect(await getQrStyle(wsA, db, id)).toEqual(ink);
    expect(await saveQrStyle(wsA, db, id, null)).toEqual({ ok: true });
    expect(await getQrStyle(wsA, db, id)).toBeNull();
  });

  it("takes the form's own picture as the logo", async () => {
    const id = await make(wsA, projectA);
    const logoId = await picture(wsA, id);
    expect(await saveQrStyle(wsA, db, id, { ...ink, logoId })).toEqual({ ok: true });
    expect(await getQrStyle(wsA, db, id)).toMatchObject({ logoId });
  });

  it("refuses a logo that is not this form's picture, and keeps the old design", async () => {
    const id = await make(wsA, projectA);
    await saveQrStyle(wsA, db, id, ink);
    const otherForm = await make(wsA, projectA);
    const otherFormsPicture = await picture(wsA, otherForm);
    const formB = await make(wsB, projectB);
    const otherWorkspacesPicture = await picture(wsB, formB);
    const answer = uuidv7();
    await db.insert(upload).values({
      id: answer,
      workspaceId: wsA,
      formId: id,
      purpose: "answer",
      questionId: "q1",
      name: "cv.pdf",
      size: 10,
      contentType: "application/pdf",
    });
    for (const logoId of [otherFormsPicture, otherWorkspacesPicture, answer, uuidv7()]) {
      expect(await saveQrStyle(wsA, db, id, { ...ink, logoId }), logoId).toEqual({
        ok: false,
        error: "logo",
      });
    }
    expect(await getQrStyle(wsA, db, id)).toEqual(ink);
  });

  it("another workspace can neither read nor change it", async () => {
    const id = await make(wsA, projectA);
    await saveQrStyle(wsA, db, id, ink);
    expect(await getQrStyle(wsB, db, id)).toBeUndefined();
    expect(await saveQrStyle(wsB, db, id, PLAIN_QR)).toEqual({ ok: false, error: "not_found" });
    expect(await saveQrStyle(wsB, db, id, null)).toEqual({ ok: false, error: "not_found" });
    // B's own picture id does not let B in either.
    const formB = await make(wsB, projectB);
    const logoId = await picture(wsB, formB);
    expect(await saveQrStyle(wsB, db, id, { ...ink, logoId })).toEqual({
      ok: false,
      error: "logo",
    });
    expect(await getQrStyle(wsA, db, id)).toEqual(ink);
  });

  it("a missing form is not found", async () => {
    expect(await getQrStyle(wsA, db, uuidv7())).toBeUndefined();
    expect(await saveQrStyle(wsA, db, uuidv7(), ink)).toEqual({ ok: false, error: "not_found" });
  });
});
