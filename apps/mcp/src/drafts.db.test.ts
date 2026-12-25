import {
  importSealKey,
  PUBLISH_ERRORS,
  refusedDraftProblems,
  SaveDraftInput,
} from "@papertwig/core";
import { WAITLIST_ERRORS } from "@papertwig/core/waitlist";
import { schema } from "@papertwig/db";
import { createPost, getPost, setPostPublished } from "@papertwig/db/changelog";
import { openBoard } from "@papertwig/db/feedback";
import { getForm, listForms, publishForm } from "@papertwig/db/form";
import { createProject } from "@papertwig/db/project";
import { type McpTestOwner, mcpTestDatabase } from "@papertwig/db/test-database";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Caller, type WorkspaceId, workerCaller } from "./db-harness.ts";

// Phase 8b slice 4: the draft tools through the whole Worker on a real database. Drafts pass
// the builder's own checks, the live form and the public changelog never change, and
// nothing is queued (no outbox row).

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(4))));
const WRITE = ["read", "write"];

let h: McpTestOwner & Caller;
const ids = { board: "", noBoard: "", otherProject: "", otherPost: "", published: "" };

async function project(ws: WorkspaceId, board: boolean) {
  const r = await createProject(ws, h.db, "pro", {
    name: "Acme",
    slug: `drafts-${crypto.randomUUID().slice(0, 8)}`,
  });
  if (!r.ok) throw new Error(r.error);
  if (board) {
    const opened = await openBoard(ws, h.db, key, r.project.id);
    if (!opened.ok) throw new Error(opened.error);
  }
  return r.project.id;
}

async function post(ws: WorkspaceId, projectId: string, title: string) {
  const r = await createPost(ws, h.db, projectId, {
    title,
    body: "Body",
    slug: "",
    tags: ["new"],
    ideaIds: [],
  });
  if (!r.ok) throw new Error(r.error);
  return r.id;
}

const outboxRows = () => h.db.$count(schema.outbox);

beforeAll(async () => {
  const owner = await mcpTestDatabase();
  h = { ...owner, ...(await workerCaller(owner)) };
  ids.board = await project(h.wsA, true);
  ids.noBoard = await project(h.wsA, false);
  ids.otherProject = await project(h.wsB, true);
  ids.otherPost = await post(h.wsB, ids.otherProject, "B's post");
  ids.published = await post(h.wsA, ids.board, "Live news");
  await setPostPublished(h.wsA, h.db, key, ids.board, ids.published, true);
});

afterAll(async () => {
  await h.end();
});

const emailDraft = {
  layout: "single",
  questions: [{ id: "q1", type: "email", label: "Your email", required: true }],
};

describe("the write scope", () => {
  it.each([
    "create_form_draft",
    "update_form_draft",
    "create_changelog_draft",
    "update_changelog_draft",
  ])("%s is refused with a 403 asking for write", async (name) => {
    const r = await h.call(name, { project: ids.board });
    expect(r.status).toBe(403);
    expect(r.challenge).toContain('scope="write"');
  });
});

describe("form drafts", () => {
  it("creates a draft from a template, and flags an empty draft as not publishable", async () => {
    const r = await h.call("create_form_draft", { project: ids.board, name: "Survey" }, WRITE);
    expect(r.isError, r.text).toBe(false);
    expect(r.data).toMatchObject({
      form: { name: "Survey", kind: "form", revision: 0 },
      blocksPublishing: [],
    });

    const empty = await h.call(
      "create_form_draft",
      { project: ids.board, name: "Empty", draft: { layout: "steps", questions: [] } },
      WRITE,
    );
    expect(empty.data).toMatchObject({
      blocksPublishing: [{ path: [], message: PUBLISH_ERRORS.empty }],
    });
  });

  it("creates a waitlist with its own draft, flagged without an email question", async () => {
    const r = await h.call(
      "create_form_draft",
      {
        project: ids.board,
        name: "Launch",
        template: "waitlist",
        draft: {
          layout: "single",
          questions: [{ id: "q1", type: "short_text", label: "Name", required: true }],
        },
      },
      WRITE,
    );
    expect(r.data).toMatchObject({
      form: { kind: "waitlist" },
      blocksPublishing: [{ message: WAITLIST_ERRORS.noEmail }],
    });

    // One per project: a second is refused, naming the one to change instead.
    const before = (await listForms(h.wsA, h.db)).length;
    const again = await h.call(
      "create_form_draft",
      { project: ids.board, name: "Another", template: "waitlist" },
      WRITE,
    );
    expect(again.isError).toBe(true);
    expect(again.text).toContain("This project already has a waitlist.");
    const [first] = (await listForms(h.wsA, h.db)).filter((f) => f.kind === "waitlist");
    expect(again.text).toContain(first?.id);
    expect((await listForms(h.wsA, h.db)).length).toBe(before);
  });

  it("refuses a draft the builder would refuse, with the builder's problems, saving nothing", async () => {
    const bad = {
      layout: "single",
      questions: [
        { id: "q1", type: "short_text", label: "", required: false },
        { id: "q1", type: "single_choice", label: "Pick", required: false, options: [] },
      ],
    };
    const before = (await listForms(h.wsA, h.db)).length;
    const r = await h.call(
      "create_form_draft",
      { project: ids.board, name: "Bad", draft: bad },
      WRITE,
    );
    expect(r.isError).toBe(true);
    const parsed = SaveDraftInput.safeParse({
      id: crypto.randomUUID(),
      revision: 0,
      name: "Bad",
      draft: bad,
    });
    if (parsed.success) throw new Error("the builder should refuse it too");
    const problems = refusedDraftProblems(parsed.error);
    expect(problems.length).toBeGreaterThan(1);
    for (const p of problems) expect(r.text).toContain(`${p.path.join(".")}: ${p.message}`);
    expect((await listForms(h.wsA, h.db)).length).toBe(before);
  });

  it("updates a draft by revision, refuses a stale one, and leaves the live form alone", async () => {
    const made = await h.call(
      "create_form_draft",
      { project: ids.board, name: "Contact", draft: emailDraft },
      WRITE,
    );
    const id = (made.data as { form: { id: string } }).form.id;
    const live = await publishForm(h.wsA, h.db, key, "starter", { id, revision: 0 });
    expect(live.ok).toBe(true);

    const changed = {
      ...emailDraft,
      questions: [
        ...emailDraft.questions,
        { id: "q2", type: "long_text", label: "Message", required: false },
      ],
    };
    const r = await h.call("update_form_draft", { form: id, revision: 0, draft: changed }, WRITE);
    expect(r.data).toMatchObject({
      form: { id, name: "Contact", revision: 1 },
      blocksPublishing: [],
    });
    expect(await getForm(h.wsA, h.db, id)).toMatchObject({
      published: { number: 1, upToDate: false },
      draft: { questions: [{ id: "q1" }, { id: "q2" }] },
    });

    const stale = await h.call(
      "update_form_draft",
      { form: id, revision: 0, name: "Other", draft: emailDraft },
      WRITE,
    );
    expect(stale.isError).toBe(true);
    expect(stale.text).toContain("changed since revision 0");
    expect((await getForm(h.wsA, h.db, id))?.name).toBe("Contact");
  });

  it("does not find B's form or project from A", async () => {
    const formB = await h.call(
      "create_form_draft",
      { project: ids.otherProject, name: "B form", workspace: h.wsB },
      WRITE,
    );
    const idB = (formB.data as { form: { id: string } }).form.id;
    const update = await h.call(
      "update_form_draft",
      { form: idB, revision: 0, draft: emailDraft },
      WRITE,
    );
    expect(update.text).toBe("That form was not found in this workspace.");
    const create = await h.call(
      "create_form_draft",
      { project: ids.otherProject, name: "X" },
      WRITE,
    );
    expect(create.text).toBe("That project was not found in this workspace.");
  });
});

describe("changelog drafts", () => {
  it("creates a draft, and explains a project without a board", async () => {
    const r = await h.call(
      "create_changelog_draft",
      { project: ids.board, title: "Dark mode", body: "It's here.", tags: ["new"] },
      WRITE,
    );
    expect(r.data).toMatchObject({ post: { slug: "dark-mode", status: "draft" } });
    const none = await h.call(
      "create_changelog_draft",
      { project: ids.noBoard, title: "X", body: "" },
      WRITE,
    );
    expect(none.text).toContain("no feedback board yet");
    const other = await h.call(
      "create_changelog_draft",
      { project: ids.otherProject, title: "X", body: "" },
      WRITE,
    );
    expect(other.text).toBe("That project was not found in this workspace.");
  });

  it("refuses a title the dashboard would refuse", async () => {
    const r = await h.call(
      "create_changelog_draft",
      { project: ids.board, title: "", body: "Text" },
      WRITE,
    );
    expect(r.isError).toBe(true);
    expect(r.text).toContain("title:");
  });

  it("changes only the fields given, and reads the whole body back", async () => {
    const id = await post(h.wsA, ids.board, "First title");
    const long = "y".repeat(6_000);
    await h.call("update_changelog_draft", { project: ids.board, post: id, body: long }, WRITE);
    await h.call(
      "update_changelog_draft",
      { project: ids.board, post: id, title: "Second title" },
      WRITE,
    );
    expect(await getPost(h.wsA, h.db, ids.board, id)).toMatchObject({
      title: "Second title",
      bodyMd: long,
      tags: ["new"],
      status: "draft",
    });
    const read = await h.call("get_changelog_post", { project: ids.board, post: id });
    expect(read.data).toMatchObject({ post: { bodyMarkdown: long, truncated: false } });
  });

  it("refuses a published post and leaves it as it was", async () => {
    const r = await h.call(
      "update_changelog_draft",
      { project: ids.board, post: ids.published, title: "Changed" },
      WRITE,
    );
    expect(r.isError).toBe(true);
    expect(r.text).toContain("published");
    expect((await getPost(h.wsA, h.db, ids.board, ids.published))?.title).toBe("Live news");
  });

  it("does not find B's post from A", async () => {
    const r = await h.call(
      "update_changelog_draft",
      { project: ids.otherProject, post: ids.otherPost, title: "Mine now" },
      WRITE,
    );
    expect(r.text).toBe("That changelog post was not found in this workspace.");
  });
});

describe("side effects", () => {
  it("no draft tool adds an outbox row (no email, webhook or rebuild)", async () => {
    const before = await outboxRows();
    expect(before).toBeGreaterThan(0); // publishing in beforeAll queued some: the count works
    const made = await h.call(
      "create_form_draft",
      { project: ids.board, name: "Quiet", draft: emailDraft },
      WRITE,
    );
    const form = (made.data as { form: { id: string } }).form.id;
    await h.call("update_form_draft", { form, revision: 0, draft: emailDraft }, WRITE);
    const created = await h.call(
      "create_changelog_draft",
      { project: ids.board, title: "Quiet news", body: "Shh" },
      WRITE,
    );
    const postId = (created.data as { post: { id: string } }).post.id;
    await h.call(
      "update_changelog_draft",
      { project: ids.board, post: postId, body: "Still quiet" },
      WRITE,
    );
    expect(await outboxRows()).toBe(before);
  });
});

describe("the audit (slice 6)", () => {
  const actions = async () =>
    (await h.db.select().from(schema.mcpAction))
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : 1))
      .map((a) => ({
        workspaceId: a.workspaceId,
        userId: a.userId,
        tool: a.tool,
        detail: a.detail,
      }));

  it("records each draft change once, with ids only; a refused one records nothing", async () => {
    await h.db.delete(schema.mcpAction);
    const made = await h.call("create_form_draft", { project: ids.board, name: "Kept" }, WRITE);
    const form = (made.data as { form: { id: string } }).form.id;
    await h.call("update_form_draft", { form, revision: 0, draft: emailDraft }, WRITE);
    // Refused: a stale revision, a draft the builder refuses, B's project.
    await h.call("update_form_draft", { form, revision: 0, draft: emailDraft }, WRITE);
    await h.call("update_form_draft", { form, revision: 1, draft: { layout: "x" } }, WRITE);
    await h.call("create_form_draft", { project: ids.otherProject, name: "X" }, WRITE);
    const created = await h.call(
      "create_changelog_draft",
      { project: ids.board, title: "Audited", body: "Body" },
      WRITE,
    );
    const post = (created.data as { post: { id: string } }).post.id;
    await h.call("update_changelog_draft", { project: ids.board, post, body: "New" }, WRITE);
    await h.call("get_form", { form }, WRITE);

    const who = { workspaceId: h.wsA, userId: h.userId };
    expect(await actions()).toEqual([
      { ...who, tool: "create_form_draft", detail: { form } },
      { ...who, tool: "update_form_draft", detail: { form, revision: 1 } },
      { ...who, tool: "create_changelog_draft", detail: { project: ids.board, post } },
      { ...who, tool: "update_changelog_draft", detail: { project: ids.board, post } },
    ]);
  });
});
