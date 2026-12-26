import { importSealKey } from "@papertwig/core";
import type { TestimonialStatus } from "@papertwig/core/testimonial";
import type { TestimonialFilters } from "@papertwig/core/testimonial-organise";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "./outbox.ts";
import { createProject, type Project } from "./project.ts";
import { user } from "./schema/auth.ts";
import { testimonial } from "./schema/testimonial.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { testimonialOverview } from "./testimonial.ts";
import {
  addTestimonialTag,
  removeTestimonialTag,
  setTestimonialTags,
} from "./testimonial-decide.ts";
import { ensureWorkspace } from "./workspace.ts";

// Dandelion Testimonials, slice 4: search, the filters by rating and tag, the project's
// tags, setting one testimonial's tags and adding one tag to many; A/B isolation.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(6))));
let drop: () => Promise<void>;
let url: string;
let client: Client;
let db: Db;
let n = 0;

beforeAll(async () => {
  ({ url, drop } = await createTestDatabase());
  client = new Client({ connectionString: url });
  await client.connect();
  db = drizzle(client);
});

afterAll(async () => {
  await client.end();
  await drop();
});

async function person(): Promise<WorkspaceId> {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  return (await ensureWorkspace(db, userId)).id;
}

async function project(ws: WorkspaceId): Promise<Project> {
  const r = await createProject(ws, db, "pro", {
    name: "Acme",
    slug: `organise-${++n}-${uuidv7().slice(-6)}`,
  });
  if (!r.ok) throw new Error(r.error);
  return r.project;
}

type Row = {
  text?: string;
  name?: string;
  role?: string | null;
  rating?: number;
  status?: TestimonialStatus;
  tags?: string[];
};

/** A testimonial put in directly (a second project is locked on Free); its id. */
async function row(ws: WorkspaceId, p: Project, r: Row = {}): Promise<string> {
  const id = uuidv7();
  await db.insert(testimonial).values({
    id,
    workspaceId: ws,
    projectId: p.id,
    rating: r.rating ?? 5,
    text: r.text ?? "Lovely",
    authorName: r.name ?? "Ada",
    authorRole: r.role ?? null,
    status: r.status ?? "pending",
    tags: r.tags ?? [],
    consentAt: new Date(),
  });
  return id;
}

const tagsOf = async (id: string) =>
  (await db.select({ t: testimonial.tags }).from(testimonial).where(eq(testimonial.id, id)))[0]?.t;

/** The ids listed for these filters, newest first. */
async function listed(ws: WorkspaceId, p: Project, f: Partial<TestimonialFilters>) {
  const o = await testimonialOverview(ws, db, p.id, { show: "pending", q: "", ...f });
  return o?.testimonials.map((t) => t.id);
}

describe("search", () => {
  it("matches the words, the name or the role, whatever the case", async () => {
    const ws = await person();
    const p = await project(ws);
    const words = await row(ws, p, { text: "The ONBOARDING was smooth" });
    const name = await row(ws, p, { name: "Grace Onboard" });
    const role = await row(ws, p, { role: "Head of onboarding" });
    await row(ws, p, { text: "Nothing to see", name: "Linus", role: null });
    expect(await listed(ws, p, { q: "onboard" })).toEqual([role, name, words]);
    expect(await listed(ws, p, { q: "nobody" })).toEqual([]);
  });

  it("takes %, _ and \\ as themselves, not as patterns", async () => {
    const ws = await person();
    const p = await project(ws);
    const pct = await row(ws, p, { text: "Saved 50% of our time" });
    const under = await row(ws, p, { text: "Uses snake_case names" });
    const slash = await row(ws, p, { text: "A back\\slash here" });
    await row(ws, p, { text: "Saved 500 hours, snakeXcase" });
    expect(await listed(ws, p, { q: "50%" })).toEqual([pct]);
    expect(await listed(ws, p, { q: "%" })).toEqual([pct]);
    expect(await listed(ws, p, { q: "e_c" })).toEqual([under]);
    expect(await listed(ws, p, { q: "\\" })).toEqual([slash]);
  });
});

describe("filters", () => {
  it("filters by this many stars and up, and by one tag, together with the search", async () => {
    const ws = await person();
    const p = await project(ws);
    const five = await row(ws, p, { rating: 5, tags: ["pricing", "launch"] });
    const four = await row(ws, p, { rating: 4, tags: ["pricing"], text: "Great support" });
    const three = await row(ws, p, { rating: 3, tags: ["launch"] });
    expect(await listed(ws, p, { rating: 4 })).toEqual([four, five]);
    expect(await listed(ws, p, { rating: 3 })).toEqual([three, four, five]);
    expect(await listed(ws, p, { rating: 5 })).toEqual([five]);
    expect(await listed(ws, p, { tag: "pricing" })).toEqual([four, five]);
    expect(await listed(ws, p, { tag: "launch", rating: 4 })).toEqual([five]);
    expect(await listed(ws, p, { tag: "pricing", q: "support" })).toEqual([four]);
    expect(await listed(ws, p, { tag: "nowhere" })).toEqual([]);
    // A tag matches whole: "price" is not "pricing".
    expect(await listed(ws, p, { tag: "price" })).toEqual([]);
  });

  it("counts each tab under the filters, while the total counts everything", async () => {
    const ws = await person();
    const p = await project(ws);
    await row(ws, p, { status: "pending", tags: ["launch"] });
    await row(ws, p, { status: "pending" });
    await row(ws, p, { status: "approved", tags: ["launch"] });
    await row(ws, p, { status: "rejected" });
    const o = await testimonialOverview(ws, db, p.id, { show: "approved", q: "", tag: "launch" });
    expect(o?.counts).toEqual({ pending: 1, approved: 1, rejected: 0 });
    expect(o?.total).toBe(4);
    expect(o?.testimonials).toHaveLength(1);
    const all = await testimonialOverview(ws, db, p.id, { show: "pending", q: "" });
    expect(all?.counts).toEqual({ pending: 2, approved: 1, rejected: 1 });
  });
});

describe("pages", () => {
  it("gives one page at a time, and the last one when asked for more", async () => {
    const ws = await person();
    const p = await project(ws);
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.unshift(await row(ws, p));
    const at = async (page?: number) => {
      const o = await testimonialOverview(ws, db, p.id, { show: "pending", q: "", page }, 2);
      return [o?.page, o?.testimonials.map((t) => t.id)];
    };
    expect(await at()).toEqual([1, ids.slice(0, 2)]);
    expect(await at(2)).toEqual([2, ids.slice(2, 4)]);
    expect(await at(3)).toEqual([3, ids.slice(4)]);
    expect(await at(9)).toEqual([3, ids.slice(4)]);
    const none = await testimonialOverview(ws, db, p.id, { show: "approved", q: "", page: 4 }, 2);
    expect(none).toMatchObject({ page: 1, testimonials: [] });
  });
});

describe("the project's tags", () => {
  it("are listed once each by name, from this project only", async () => {
    const ws = await person();
    const p = await project(ws);
    const other = await project(ws);
    await row(ws, p, { tags: ["pricing", "launch"] });
    await row(ws, p, { tags: ["pricing"], status: "rejected" });
    await row(ws, other, { tags: ["elsewhere"] });
    const o = await testimonialOverview(ws, db, p.id);
    expect(o?.tags).toEqual(["launch", "pricing"]);
    expect(o?.testimonials.find((t) => t.tags.length === 2)?.tags).toEqual(["pricing", "launch"]);
  });

  it("keeps the 100 most used when there are more", async () => {
    const ws = await person();
    const p = await project(ws);
    // 11 rows of 10 tags each: 110 tags, "zz-popular" on every row.
    for (let r = 0; r < 11; r++) {
      const tags = Array.from({ length: 9 }, (_, i) => `t${r}-${i}`);
      await row(ws, p, { tags: [...tags, "zz-popular"] });
    }
    const o = await testimonialOverview(ws, db, p.id);
    expect(o?.tags).toHaveLength(100);
    expect(o?.tags).toContain("zz-popular");
  });
});

describe("setTestimonialTags", () => {
  it("replaces one testimonial's tags, and an empty list removes them", async () => {
    const ws = await person();
    const p = await project(ws);
    const id = await row(ws, p, { tags: ["old"] });
    expect((await setTestimonialTags(ws, db, key, p.id, id, ["pricing", "launch"])).saved).toBe(
      true,
    );
    expect(await tagsOf(id)).toEqual(["pricing", "launch"]);
    expect((await setTestimonialTags(ws, db, key, p.id, id, [])).saved).toBe(true);
    expect(await tagsOf(id)).toEqual([]);
  });

  it("is false for another project's testimonial or one that is gone", async () => {
    const ws = await person();
    const p = await project(ws);
    const other = await project(ws);
    const theirs = await row(ws, other, { tags: ["keep"] });
    expect((await setTestimonialTags(ws, db, key, p.id, theirs, ["x"])).saved).toBe(false);
    expect((await setTestimonialTags(ws, db, key, p.id, uuidv7(), ["x"])).saved).toBe(false);
    expect(await tagsOf(theirs)).toEqual(["keep"]);
  });

  it("cannot store more than 10 tags (a database check)", async () => {
    const ws = await person();
    const p = await project(ws);
    const id = await row(ws, p);
    const eleven = Array.from({ length: 11 }, (_, i) => `t${i}`);
    await expect(setTestimonialTags(ws, db, key, p.id, id, eleven)).rejects.toThrow();
    await expect(row(ws, p, { tags: eleven })).rejects.toThrow();
  });
});

describe("addTestimonialTag", () => {
  it("adds the tag once, skipping those that have it or have 10 tags", async () => {
    const ws = await person();
    const p = await project(ws);
    const plain = await row(ws, p, { tags: ["pricing"] });
    const has = await row(ws, p, { tags: ["launch"] });
    const full = await row(ws, p, { tags: Array.from({ length: 10 }, (_, i) => `t${i}`) });
    const result = await addTestimonialTag(ws, db, key, p.id, [plain, has, full], "launch");
    expect(result).toEqual({ tagged: 1, full: 1, found: 3, jobIds: [] });
    expect(await tagsOf(plain)).toEqual(["pricing", "launch"]);
    expect(await tagsOf(has)).toEqual(["launch"]);
    expect(await tagsOf(full)).toHaveLength(10);
    // Again: nothing changes, and none is full for want of room.
    expect(await addTestimonialTag(ws, db, key, p.id, [plain, has], "launch")).toEqual({
      tagged: 0,
      full: 0,
      found: 2,
      jobIds: [],
    });
  });

  it("finds nothing of another project, and nothing for no ids", async () => {
    const ws = await person();
    const p = await project(ws);
    const other = await project(ws);
    const theirs = await row(ws, other);
    expect(await addTestimonialTag(ws, db, key, p.id, [theirs, uuidv7()], "launch")).toEqual({
      tagged: 0,
      full: 0,
      found: 0,
      jobIds: [],
    });
    expect(await addTestimonialTag(ws, db, key, p.id, [], "launch")).toEqual({
      tagged: 0,
      full: 0,
      found: 0,
      jobIds: [],
    });
    expect(await tagsOf(theirs)).toEqual([]);
  });
});

describe("removeTestimonialTag (Phase 8b, the MCP tag tool)", () => {
  it("takes the tag off those that have it, of this project only", async () => {
    const ws = await person();
    const p = await project(ws);
    const other = await project(ws);
    const has = await row(ws, p, { tags: ["launch", "pricing"] });
    const lacks = await row(ws, p, { tags: ["pricing"] });
    const theirs = await row(ws, other, { tags: ["launch"] });
    expect(await removeTestimonialTag(ws, db, key, p.id, [has, lacks, theirs], "launch")).toEqual({
      untagged: 1,
      jobIds: [],
    });
    expect(await tagsOf(has)).toEqual(["pricing"]);
    expect(await tagsOf(lacks)).toEqual(["pricing"]);
    expect(await tagsOf(theirs)).toEqual(["launch"]);
    expect(await removeTestimonialTag(ws, db, key, p.id, [], "launch")).toEqual({
      untagged: 0,
      jobIds: [],
    });
  });
});

describe("workspace A cannot organise B's testimonials", () => {
  it("tags nothing of another workspace's, and its filtered overview is not found", async () => {
    const a = await person();
    const b = await person();
    const pa = await project(a);
    const id = await row(a, pa, { tags: ["mine"] });
    expect((await setTestimonialTags(b, db, key, pa.id, id, ["theirs"])).saved).toBe(false);
    expect(await addTestimonialTag(b, db, key, pa.id, [id], "theirs")).toEqual({
      tagged: 0,
      full: 0,
      found: 0,
      jobIds: [],
    });
    expect(await removeTestimonialTag(b, db, key, pa.id, [id], "mine")).toEqual({
      untagged: 0,
      jobIds: [],
    });
    expect(await tagsOf(id)).toEqual(["mine"]);
    expect(
      await testimonialOverview(b, db, pa.id, { show: "pending", q: "", tag: "mine", rating: 1 }),
    ).toBeNull();
    // B's own project lists none of A's tags.
    const pb = await project(b);
    expect((await testimonialOverview(b, db, pb.id))?.tags).toEqual([]);
  });
});
