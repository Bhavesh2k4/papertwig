import { type FormDefinition, importSealKey } from "@papertwig/core";
import { schema } from "@papertwig/db";
import { openBoard, setIdeaStatus } from "@papertwig/db/feedback";
import { createForm, getForm } from "@papertwig/db/form";
import { getIdea } from "@papertwig/db/idea-owner";
import { createProject } from "@papertwig/db/project";
import { submitIdea } from "@papertwig/db/public-board";
import { type McpTestOwner, mcpTestDatabase } from "@papertwig/db/test-database";
import { createWall } from "@papertwig/db/testimonial-wall";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Caller, type ToolAnswer, type WorkspaceId, workerCaller } from "./db-harness.ts";

// Phase 8b slice 5: the publish tools through the whole Worker on a real database. A first
// call changes nothing and returns a preview with a code; only the same arguments with that
// code, once, make the change, and the change's outbox jobs are queued.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(5))));
const PUBLISH = ["read", "publish"];
const rid = () => crypto.randomUUID();

let h: McpTestOwner & Caller;
const ids = {
  project: "",
  projectSlug: "",
  otherProject: "",
  otherForm: "",
  openIdea: "",
  pendingIdea: "",
  declinedIdea: "",
  otherIdea: "",
  approved: [] as string[],
  pending: "",
  otherTestimonial: "",
};

const def: FormDefinition = {
  layout: "single",
  questions: [{ id: "name", type: "short_text", label: "Name", required: false }],
};

async function project(ws: WorkspaceId) {
  const r = await createProject(ws, h.db, "pro", {
    name: "Acme",
    slug: `publish-${rid().slice(0, 8)}`,
  });
  if (!r.ok) throw new Error(r.error);
  const opened = await openBoard(ws, h.db, key, r.project.id);
  if (!opened.ok) throw new Error(opened.error);
  return r.project;
}

async function form(ws: WorkspaceId, projectId: string, draft: FormDefinition = def) {
  const f = await createForm(ws, h.db, { projectId, name: `Form ${rid().slice(0, 6)}`, draft });
  if (!f.ok) throw new Error(f.error);
  return f.id;
}

async function idea(ws: WorkspaceId, p: { id: string; slug: string }, then?: "open" | "declined") {
  const r = await submitIdea(h.db, key, p.slug, {
    title: "Dark mode",
    details: "Please",
    categoryId: null,
    name: "Eve",
    email: `eve-${rid().slice(0, 6)}@example.test`,
  });
  if (!r.ok) throw new Error(r.error);
  if (then) {
    const moved = await setIdeaStatus(ws, h.db, key, p.id, r.ideaId, then);
    if (!moved.ok) throw new Error(moved.error);
  }
  return r.ideaId;
}

async function testimonial(
  ws: WorkspaceId,
  projectId: string,
  status: "approved" | "pending",
  tags: string[] = [],
) {
  const id = rid();
  await h.db.insert(schema.testimonial).values({
    id,
    workspaceId: ws,
    projectId,
    rating: 5,
    text: "Great",
    authorName: "Ada",
    status,
    tags,
    consentAt: new Date(),
  });
  return id;
}

/** A testimonial's tags. */
const tagsOf = async (id: string) =>
  (await h.db.select().from(schema.testimonial)).find((t) => t.id === id)?.tags;

type Preview = { preview: Record<string, unknown>; confirm: string; expiresAt: string };

/** The first step, which must answer with a code. */
async function preview(name: string, args: Record<string, unknown>): Promise<Preview> {
  const r = await h.call(name, args, PUBLISH);
  expect(r.isError, r.text).toBe(false);
  return r.data as Preview;
}

/** Both steps: the preview, then the same arguments with its code. */
async function confirmed(name: string, args: Record<string, unknown>): Promise<ToolAnswer> {
  const { confirm } = await preview(name, args);
  return h.call(name, { ...args, confirm }, PUBLISH);
}

beforeAll(async () => {
  const owner = await mcpTestDatabase();
  h = { ...owner, ...(await workerCaller(owner)) };
  const p = await project(h.wsA);
  ids.project = p.id;
  ids.projectSlug = p.slug;
  ids.openIdea = await idea(h.wsA, p, "open");
  ids.pendingIdea = await idea(h.wsA, p);
  ids.declinedIdea = await idea(h.wsA, p, "declined");
  ids.approved = [
    await testimonial(h.wsA, p.id, "approved"),
    await testimonial(h.wsA, p.id, "approved"),
  ];
  ids.pending = await testimonial(h.wsA, p.id, "pending");
  // A wall, so tags on approved testimonials queue its rebuild.
  const wall = await createWall(h.wsA, h.db, key, p.id, {
    name: "Home",
    slug: "home",
    layout: "masonry",
    pick: "all",
    tags: [],
    minRating: null,
    picked: [],
    theme: "plain",
    sites: [],
  });
  if (!wall.ok) throw new Error(wall.error);

  const q = await project(h.wsB);
  ids.otherProject = q.id;
  ids.otherForm = await form(h.wsB, q.id);
  ids.otherIdea = await idea(h.wsB, q, "open");
  ids.otherTestimonial = await testimonial(h.wsB, q.id, "approved");
});

afterAll(async () => {
  await h.end();
});

describe("the publish scope", () => {
  it.each([
    ["publish_form", () => ({ form: ids.otherForm, revision: 0 })],
    ["set_idea_status", () => ({ project: ids.project, idea: ids.openIdea, status: "planned" })],
    [
      "tag_testimonials",
      () => ({ project: ids.project, testimonials: ids.approved, tag: "x", action: "add" }),
    ],
  ] as const)("%s is refused with a 403 asking for publish", async (name, args) => {
    const r = await h.call(name, args(), ["read", "responses", "write"]);
    expect(r.status).toBe(403);
    expect(r.challenge).toMatch(/insufficient_scope/);
    expect(r.challenge).toMatch(/publish/);
  });
});

describe("the confirmation code", () => {
  it("previews without changing anything, then publishes once with the code", async () => {
    const id = await form(h.wsA, ids.project);
    const queuedBefore = h.queued.length;
    const first = await preview("publish_form", { form: id, revision: 0 });
    expect(first.preview).toMatchObject({
      live: "not published yet",
      becomes: "version 1, with 1 questions",
    });
    expect(first.confirm.length).toBeGreaterThanOrEqual(40);
    expect((await getForm(h.wsA, h.db, id))?.published).toBeNull();
    expect(h.queued.length).toBe(queuedBefore);

    const done = await h.call(
      "publish_form",
      { form: id, revision: 0, confirm: first.confirm },
      PUBLISH,
    );
    expect(done.data).toEqual({ published: { form: id, version: 1 } });
    expect((await getForm(h.wsA, h.db, id))?.published).toMatchObject({ number: 1 });
    expect(h.queued.length).toBe(queuedBefore + 1);
  });

  it("refuses a used code, another tool's code, and a code for other arguments", async () => {
    const id = await form(h.wsA, ids.project);
    const other = await form(h.wsA, ids.project);
    const { confirm } = await preview("publish_form", { form: id, revision: 0 });

    // For other arguments: refused, and not spent.
    const wrong = await h.call("publish_form", { form: other, revision: 0, confirm }, PUBLISH);
    expect(wrong.text).toMatch(/^That confirmation code doesn't work/);
    expect((await getForm(h.wsA, h.db, other))?.published).toBeNull();

    // Another tool's code.
    const tagCode = (
      await preview("tag_testimonials", {
        project: ids.project,
        testimonials: ids.approved,
        tag: "x",
        action: "add",
      })
    ).confirm;
    const crossed = await h.call(
      "publish_form",
      { form: id, revision: 0, confirm: tagCode },
      PUBLISH,
    );
    expect(crossed.text).toMatch(/^That confirmation code doesn't work/);

    // Neither refusal spent the right code.
    expect(
      (await h.call("publish_form", { form: id, revision: 0, confirm }, PUBLISH)).isError,
    ).toBe(false);
  });

  it("refuses a code used once already", async () => {
    // A tag added twice still previews, so the second call reaches the code check.
    const args = { project: ids.project, testimonials: ids.approved, tag: "twice", action: "add" };
    const { confirm } = await preview("tag_testimonials", args);
    expect((await h.call("tag_testimonials", { ...args, confirm }, PUBLISH)).isError).toBe(false);
    const again = await h.call("tag_testimonials", { ...args, confirm }, PUBLISH);
    expect(again.text).toMatch(/^That confirmation code doesn't work/);
  });

  it("refuses a made-up code", async () => {
    const id = await form(h.wsA, ids.project);
    const r = await h.call(
      "publish_form",
      { form: id, revision: 0, confirm: "x".repeat(43) },
      PUBLISH,
    );
    expect(r.text).toMatch(/^That confirmation code doesn't work/);
    expect((await getForm(h.wsA, h.db, id))?.published).toBeNull();
  });
});

describe("publish_form", () => {
  it("lists the problems of a draft that can't be published, and gives no code", async () => {
    const id = await form(h.wsA, ids.project, { layout: "single", questions: [] });
    const r = await h.call("publish_form", { form: id, revision: 0 }, PUBLISH);
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(/^This draft can't be published yet:\n- \(form\): /);
    expect(r.text).not.toMatch(/confirm/);
  });

  it("refuses a stale revision, and a form already up to date", async () => {
    const id = await form(h.wsA, ids.project);
    const stale = await h.call("publish_form", { form: id, revision: 3 }, PUBLISH);
    expect(stale.text).toMatch(/^The draft changed since revision 3\./);
    expect((await confirmed("publish_form", { form: id, revision: 0 })).isError).toBe(false);
    const same = await h.call("publish_form", { form: id, revision: 0 }, PUBLISH);
    expect(same.text).toBe("The live form already matches the draft.");
  });
});

describe("set_idea_status", () => {
  it("previews the move, then moves the idea and queues the board's jobs", async () => {
    const args = { project: ids.project, idea: ids.openIdea, status: "planned" };
    const first = await preview("set_idea_status", args);
    expect(first.preview).toMatchObject({
      idea: { id: ids.openIdea, title: { kind: "visitor_content", text: "Dark mode" } },
      from: "open",
      to: "planned",
    });
    expect((await getIdea(h.wsA, h.db, ids.project, ids.openIdea))?.status).toBe("open");

    const queuedBefore = h.queued.length;
    const done = await h.call("set_idea_status", { ...args, confirm: first.confirm }, PUBLISH);
    expect(done.data).toEqual({ idea: { id: ids.openIdea, status: "planned" } });
    expect((await getIdea(h.wsA, h.db, ids.project, ids.openIdea))?.status).toBe("planned");
    expect(h.queued.length).toBeGreaterThan(queuedBefore);
  });

  it.each([
    ["pendingIdea", /waiting for approval/],
    ["declinedIdea", /declined/],
  ] as const)("refuses an idea off the board (%s)", async (which, message) => {
    const r = await h.call(
      "set_idea_status",
      { project: ids.project, idea: ids[which], status: "open" },
      PUBLISH,
    );
    expect(r.isError).toBe(true);
    expect(r.text).toMatch(message);
    expect(r.text).toMatch(/stays in Papertwig/);
  });

  it("refuses a move to the status it has", async () => {
    const id = await idea(h.wsA, { id: ids.project, slug: ids.projectSlug }, "open");
    const r = await h.call(
      "set_idea_status",
      { project: ids.project, idea: id, status: "open" },
      PUBLISH,
    );
    expect(r.text).toBe("That idea is already open.");
  });
});

describe("tag_testimonials", () => {
  it("previews the counts, then adds and removes a tag", async () => {
    const chosen = [...ids.approved, ids.pending, rid()];
    const args = { project: ids.project, testimonials: chosen, tag: "Launch", action: "add" };
    const first = await preview("tag_testimonials", args);
    expect(first.preview).toMatchObject({
      tag: "launch",
      testimonials: 3,
      notFound: 1,
      approved: 2,
    });
    expect(await tagsOf(ids.pending)).toEqual([]);

    const queuedBefore = h.queued.length;
    const added = await h.call("tag_testimonials", { ...args, confirm: first.confirm }, PUBLISH);
    expect(added.data).toEqual({ tagged: 3, alreadyFull: 0 });
    expect(await tagsOf(ids.pending)).toEqual(["launch"]);
    expect(h.queued.length).toBeGreaterThan(queuedBefore);

    const removed = await confirmed("tag_testimonials", { ...args, action: "remove" });
    expect(removed.data).toEqual({ untagged: 3 });
    expect(await tagsOf(ids.approved[0] ?? "")).not.toContain("launch");
  });

  it("does not add an 11th tag", async () => {
    const tags = Array.from({ length: 10 }, (_, i) => `t${i}`);
    const full = await testimonial(h.wsA, ids.project, "approved", tags);
    const r = await confirmed("tag_testimonials", {
      project: ids.project,
      testimonials: [full],
      tag: "more",
      action: "add",
    });
    expect(r.data).toEqual({ tagged: 0, alreadyFull: 1 });
    expect(await tagsOf(full)).toEqual(tags);
  });

  it("explains when none of the testimonials is in the project", async () => {
    const r = await h.call(
      "tag_testimonials",
      { project: ids.project, testimonials: [ids.otherTestimonial], tag: "x", action: "add" },
      PUBLISH,
    );
    expect(r.text).toBe("None of those testimonials is in this project.");
  });
});

describe("workspace isolation", () => {
  it.each([
    ["publish_form", () => ({ form: ids.otherForm, revision: 0 }), "form"],
    [
      "set_idea_status",
      () => ({ project: ids.otherProject, idea: ids.otherIdea, status: "planned" }),
      "idea",
    ],
    [
      "tag_testimonials",
      () => ({
        project: ids.otherProject,
        testimonials: [ids.otherTestimonial],
        tag: "x",
        action: "add",
      }),
      "project",
    ],
  ] as const)("%s in A does not find B's %s", async (name, args, what) => {
    const r = await h.call(name, args(), PUBLISH);
    expect(r.text).toBe(`That ${what} was not found in this workspace.`);
  });

  it("a code made in A does not work in B, and B's rows stay as they were", async () => {
    const args = { project: ids.project, testimonials: ids.approved, tag: "x", action: "add" };
    const { confirm } = await preview("tag_testimonials", args);
    const r = await h.call(
      "tag_testimonials",
      {
        ...args,
        project: ids.otherProject,
        testimonials: [ids.otherTestimonial],
        workspace: h.wsB,
        confirm,
      },
      PUBLISH,
    );
    expect(r.text).toMatch(/^That confirmation code doesn't work/);
    expect(await tagsOf(ids.otherTestimonial)).toEqual([]);
    expect((await getIdea(h.wsB, h.db, ids.otherProject, ids.otherIdea))?.status).toBe("open");
  });
});

describe("the audit (slice 6)", () => {
  const actions = async () =>
    (await h.db.select().from(schema.mcpAction))
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1))
      .map((a) => ({ workspaceId: a.workspaceId, tool: a.tool, detail: a.detail }));

  it("records each change once; previews, refusals and bad codes record nothing", async () => {
    await h.db.delete(schema.mcpAction);
    const id = await form(h.wsA, ids.project);
    const { confirm } = await preview("publish_form", { form: id, revision: 0 });
    await h.call("publish_form", { form: id, revision: 0, confirm: "y".repeat(43) }, PUBLISH);
    await h.call("publish_form", { form: ids.otherForm, revision: 0 }, PUBLISH);
    expect(await actions()).toEqual([]);

    await h.call("publish_form", { form: id, revision: 0, confirm }, PUBLISH);
    const moved = await idea(h.wsA, { id: ids.project, slug: ids.projectSlug }, "open");
    await confirmed("set_idea_status", { project: ids.project, idea: moved, status: "shipped" });
    const tag = { project: ids.project, testimonials: ids.approved, tag: "audit" };
    await confirmed("tag_testimonials", { ...tag, action: "add" });
    await confirmed("tag_testimonials", { ...tag, action: "remove" });

    const ws = { workspaceId: h.wsA };
    expect(await actions()).toEqual([
      { ...ws, tool: "publish_form", detail: { form: id, version: 1 } },
      {
        ...ws,
        tool: "set_idea_status",
        detail: { project: ids.project, idea: moved, status: "shipped" },
      },
      {
        ...ws,
        tool: "tag_testimonials",
        detail: { project: ids.project, tag: "audit", action: "add", count: 2 },
      },
      {
        ...ws,
        tool: "tag_testimonials",
        detail: { project: ids.project, tag: "audit", action: "remove", count: 2 },
      },
    ]);
  });
});
