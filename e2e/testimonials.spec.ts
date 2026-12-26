import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import {
  closeAdd,
  humanChecked,
  openAdd,
  openNewProject,
  PHONE,
  projectAddress,
  projectName,
  query,
  signIn,
} from "./form-helpers";
import { app, uniqueIp } from "./sign-in-helpers";

// Phase 8 slice 1: Dandelion Testimonials' collection form. The owner turns it on; a
// visitor on a phone leaves a rating, words, name, role and a photo, and must agree to it
// being published (Turnstile's always-pass test keys, as for forms). It waits for approval;
// the owner sees it in the dashboard, its photo served from the pages host by a short-lived
// link and stripped of its location. An SVG passed off as a PNG is refused.
// Phase 8 slice 2: the owner adds one by hand with a photo, and imports a CSV; each records
// their permission tick and waits for approval like the rest. Slice 3: the approval queue's
// tabs, approving in bulk, rejecting and moving back, and deleting after a confirmation.
// Slice 4: tags on one and in bulk, search, and the filters by rating and tag, kept by the
// tabs and after approving.

// A real 8x8 JPEG with a GPS position and an author in its EXIF (made with exiftool).
const JPEG = Buffer.from(
  "/9j/4QC0RXhpZgAATU0AKgAAAAgAAwE7AAIAAAAIAAAAMgITAAMAAAABAAEAAIglAAQAAAABAAAAOgAAAABTb21lb25lAAAFAAAAAQAAAAQCAwAAAAEAAgAAAAJOAAAAAAIABQAAAAMAAAB8AAMAAgAAAAJXAAAAAAQABQAAAAMAAACUAAAAAAAAADMAAAABAAAAHgAAAAEAAAAAAAAAAQAAAAAAAAABAAAABwAAAAEAAAAMAAAAAf/AABEIAAgACAMBIgACEQEDEQH/xAAfAAABBQEBAQEBAQAAAAAAAAAAAQIDBAUGBwgJCgv/xAC1EAACAQMDAgQDBQUEBAAAAX0BAgMABBEFEiExQQYTUWEHInEUMoGRoQgjQrHBFVLR8CQzYnKCCQoWFxgZGiUmJygpKjQ1Njc4OTpDREVGR0hJSlNUVVZXWFlaY2RlZmdoaWpzdHV2d3h5eoOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4eLj5OXm5+jp6vHy8/T19vf4+fr/xAAfAQADAQEBAQEBAQEBAAAAAAAAAQIDBAUGBwgJCgv/xAC1EQACAQIEBAMEBwUEBAABAncAAQIDEQQFITEGEkFRB2FxEyIygQgUQpGhscEJIzNS8BVictEKFiQ04SXxFxgZGiYnKCkqNTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqCg4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2dri4+Tl5ufo6ery8/T19vf4+fr/2wBDAAkJCQkJCRAJCRAWEBAQFh4WFhYWHiYeHh4eHiYuJiYmJiYmLi4uLi4uLi43Nzc3NzdAQEBAQEhISEhISEhISEj/2wBDAQsMDBIREh8RER9LMyozS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0v/3QAEAAH/2gAMAwEAAhEDEQA/ANpV1Ejzp7mPehyyAfLgccEnr70/7bJ/f/8AQaZL/wAtfoayK9t1H/SOCFOMlqj/2Q==",
  "base64",
);
const SVG = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>");

async function newProject(page: Page): Promise<string> {
  const slug = `e2e-${crypto.randomUUID().slice(0, 8)}`;
  await page.goto(`${app}/dashboard/projects`);
  await openNewProject(page);
  await projectName(page).fill("Acme");
  await projectAddress(page).fill(slug);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/projects/${slug}`);
  return slug;
}

/** The collection form as a visitor on a phone sees it, once hydrated. */
async function visit(context: BrowserContext, url: string): Promise<Page> {
  const visitor = await context.newPage();
  const ip = uniqueIp();
  await visitor.route(`${new URL(url).origin}/**`, (route) =>
    route.continue({ headers: { ...route.request().headers(), "cf-connecting-ip": ip } }),
  );
  await visitor.setViewportSize(PHONE);
  await visitor.goto(url, { waitUntil: "networkidle" });
  return visitor;
}

async function turnOn(page: Page, slug: string): Promise<string> {
  await page.goto(`${app}/dashboard/projects/${slug}/testimonials`, { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "No testimonials yet" })).toBeVisible();
  await page.getByRole("button", { name: "Turn on collection form" }).click();
  await expect(page.getByText("Send your customers this link.", { exact: false })).toBeVisible();
  return `http://${slug}.localhost:4302/testimonial`;
}

const stored = (slug: string) =>
  query<{
    status: string;
    rating: number;
    author_role: string | null;
    avatar_type: string | null;
    consent: boolean;
  }>(
    "select t.status, t.rating, t.author_role, t.avatar_type, t.consent_at is not null as consent from testimonial t join project p on p.id = t.project_id where p.slug = $1",
    [slug],
  );

test("a visitor leaves a testimonial with a photo; it waits for the owner, its location removed", async ({
  page,
  context,
  browser,
}) => {
  test.slow();
  expect(JPEG.includes("Someone")).toBe(true);
  await signIn(page);
  const slug = await newProject(page);
  const url = `http://${slug}.localhost:4302/testimonial`;

  // Until the owner turns it on, the page is not found.
  const before = await context.newPage();
  expect((await before.goto(url))?.status()).toBe(404);
  await before.close();
  await turnOn(page, slug);

  // Before the page's script runs the button is off: a click then would reload the page and
  // put the testimonial in the address.
  const plain = await browser.newContext({ javaScriptEnabled: false });
  const early = await plain.newPage();
  await early.goto(url);
  await expect(early.getByRole("button", { name: "Send testimonial" })).toBeDisabled();
  await plain.close();

  const visitor = await visit(context, url);
  await expect(visitor.getByRole("heading", { name: "Leave a testimonial" })).toBeVisible();
  const form = visitor.getByTestId("testimonial-form");
  await form.getByLabel("4 of 5 stars").check();
  await form.getByLabel("Your testimonial").fill("Set up our waitlist in ten minutes.");
  await form.getByLabel("Your name").fill("Ada Lovelace");
  await form.getByLabel(/^Role or company/).fill("Founder, Engines");
  await form
    .getByLabel(/^Your photo/)
    .setInputFiles({ name: "me.jpg", mimeType: "image/jpeg", buffer: JPEG });

  // Without the consent box ticked nothing is sent.
  await form.getByRole("button", { name: "Send testimonial" }).click();
  await expect(
    form.getByText("Tick the box to agree to your testimonial being published."),
  ).toBeVisible();
  expect(await stored(slug)).toEqual([]);

  await humanChecked(visitor);
  await form.getByLabel(/^I agree to Acme publishing/).check();
  await form.getByRole("button", { name: "Send testimonial" }).click();
  await expect(visitor.getByRole("heading", { name: "Thank you!" })).toBeVisible();
  const width = await visitor.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(PHONE.width);
  expect(await stored(slug)).toEqual([
    {
      status: "pending",
      rating: 4,
      author_role: "Founder, Engines",
      avatar_type: "image/jpeg",
      consent: true,
    },
  ]);

  // The owner sees it waiting, with the photo drawn from the pages host.
  await page.reload({ waitUntil: "networkidle" });
  const list = page.getByTestId("owner-testimonials");
  await expect(list.getByText("Ada Lovelace")).toBeVisible();
  await expect(list.getByText("Founder, Engines")).toBeVisible();
  await expect(list.getByRole("img", { name: "4 of 5 stars" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Waiting 1" })).toBeVisible();
  const photo = list.locator("img");
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(8);

  // Opened through the dashboard: a JPEG from the pages host, without the EXIF it came with.
  const [row] = await query<{ id: string }>(
    "select t.id from testimonial t join project p on p.id = t.project_id where p.slug = $1",
    [slug],
  );
  const res = await page.request.get(`${app}/dashboard/avatars/${row?.id}`);
  expect(res.status()).toBe(200);
  expect(new URL(res.url()).host).toBe(`${slug}.localhost:4302`);
  expect(res.headers()["content-type"]).toBe("image/jpeg");
  expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  const body = await res.body();
  expect(body.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
  expect(body.includes("Exif")).toBe(false);
  expect(body.includes("Someone")).toBe(false);
  expect(body.length).toBeLessThan(JPEG.length);

  // Straight to the pages host, without the signed link, it is refused.
  const direct = await context.request.get(`http://${slug}.localhost:4302/files/avatar/${row?.id}`);
  expect(direct.status()).toBe(403);
});

test("an SVG named .png is refused, and a closed form is not found", async ({ page, context }) => {
  await signIn(page);
  const slug = await newProject(page);
  const url = await turnOn(page, slug);

  const visitor = await visit(context, url);
  const form = visitor.getByTestId("testimonial-form");
  await form.getByLabel("5 of 5 stars").check();
  await form.getByLabel("Your testimonial").fill("Great");
  await form.getByLabel("Your name").fill("Mallory");
  await form
    .getByLabel(/^Your photo/)
    .setInputFiles({ name: "me.png", mimeType: "image/png", buffer: SVG });
  await form.getByLabel(/^I agree to Acme publishing/).check();
  await humanChecked(visitor);
  await form.getByRole("button", { name: "Send testimonial" }).click();
  await expect(form.getByText("Your photo must be a PNG, JPEG or WebP image.")).toBeVisible();
  expect(await stored(slug)).toEqual([]);

  // Turned off on Collect, the page is gone.
  await page.getByRole("link", { name: "Collect", exact: true }).click();
  const collecting = page.getByRole("switch", { name: "Collect testimonials" });
  await expect(collecting).toBeChecked();
  await collecting.click();
  await expect(collecting).not.toBeChecked();
  await expect(collecting).toBeEnabled();
  expect((await visitor.goto(url))?.status()).toBe(404);
});

const own = (slug: string) =>
  query<{
    source: string;
    status: string;
    author_name: string;
    text: string;
    avatar_type: string | null;
    by_owner: boolean;
  }>(
    "select t.source, t.status, t.author_name, t.text, t.avatar_type, t.consent_by = (select m.user_id from member m where m.organization_id = t.workspace_id and m.role = 'owner') as by_owner from testimonial t join project p on p.id = t.project_id where p.slug = $1 order by t.created_at, t.author_name",
    [slug],
  );

test("the owner adds one by hand with a photo and imports a CSV, each with their permission", async ({
  page,
}) => {
  await signIn(page);
  const slug = await newProject(page);
  await page.setViewportSize(PHONE);
  await page.goto(`${app}/dashboard/projects/${slug}/testimonials`, { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "No testimonials yet" })).toBeVisible();

  // By hand: the permission tick is needed; the photo loses its location.
  await openAdd(page, "Type it in");
  const add = page.getByRole("form", { name: "Add a testimonial" });
  await add.getByLabel("Their words", { exact: true }).fill("Saved us a week of work.");
  await add.getByLabel("Their name", { exact: true }).fill("Grace Hopper");
  await add.getByLabel(/^Role or company/).fill("CTO, Compilers");
  await add.getByLabel("Rating").selectOption("5");
  await add
    .getByLabel(/^Their photo/)
    .setInputFiles({ name: "grace.jpg", mimeType: "image/jpeg", buffer: JPEG });
  await add.getByRole("button", { name: "Add testimonial" }).click();
  await expect(
    add.getByText("Tick the box to confirm you have their permission to publish it."),
  ).toBeVisible();
  expect(await own(slug)).toEqual([]);
  await add.getByRole("checkbox", { name: /^I have their permission/ }).check();
  await add.getByRole("button", { name: "Add testimonial" }).click();
  await expect(add.getByText("Added. It waits for your approval with the others.")).toBeVisible();
  const list = page.getByTestId("owner-testimonials");
  await expect(list.getByText("Grace Hopper")).toBeVisible();
  await expect(list.getByText("Added by hand")).toBeVisible();
  // The first one ends the empty state without closing the form or losing its message.
  await expect(add.getByText("Added. It waits for your approval with the others.")).toBeVisible();
  await expect
    .poll(() => list.locator("img").evaluate((i: HTMLImageElement) => i.naturalWidth))
    .toBe(8);
  const [row] = await query<{ id: string }>(
    "select t.id from testimonial t join project p on p.id = t.project_id where p.slug = $1",
    [slug],
  );
  const photo = await (await page.request.get(`${app}/dashboard/avatars/${row?.id}`)).body();
  expect(photo.includes("Exif")).toBe(false);

  await closeAdd(page);

  // A CSV with a bad row stores nothing and names the row.
  await openAdd(page, "From a CSV file");
  const file = page.getByRole("form", { name: "Import testimonials" });
  await file.getByRole("checkbox", { name: /^I have permission from each person/ }).check();
  await file.getByLabel("CSV file").setInputFiles({
    name: "bad.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("name,text,rating\nAda,Good,5\nLinus,Fine,4.5\n"),
  });
  await file.getByRole("button", { name: "Import" }).click();
  await expect(file.getByText("Nothing was imported. Fix these rows and try again:")).toBeVisible();
  await expect(file.getByTestId("import-problems")).toHaveText(
    "Row 3: Choose a rating from 1 to 5 stars.",
  );
  expect(await own(slug)).toHaveLength(1);

  // A good one, as Excel saves it: byte order mark, semicolons, a quoted cell over two lines.
  await file.getByLabel("CSV file").setInputFiles({
    name: "good.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      '\uFEFFName;Text;Rating;Role\r\nAda Lovelace;"Set up in ten minutes.\nWorth it.";5;Founder\r\nLinus;Fast;4;\r\n',
    ),
  });
  await file.getByRole("checkbox", { name: /^I have permission from each person/ }).check();
  await file.getByRole("button", { name: "Import" }).click();
  await expect(
    file.getByText("Imported 2 testimonials. They wait for your approval."),
  ).toBeVisible();
  await expect(list.getByText("Imported", { exact: true })).toHaveCount(2);
  // The next file needs its own tick.
  await expect(
    file.getByRole("checkbox", { name: /^I have permission from each person/ }),
  ).not.toBeChecked();
  await closeAdd(page);
  await expect(page.getByRole("link", { name: "Waiting 3" })).toBeVisible();

  expect(await own(slug)).toEqual([
    {
      source: "manual",
      status: "pending",
      author_name: "Grace Hopper",
      text: "Saved us a week of work.",
      avatar_type: "image/jpeg",
      by_owner: true,
    },
    {
      source: "import",
      status: "pending",
      author_name: "Ada Lovelace",
      text: "Set up in ten minutes.\nWorth it.",
      avatar_type: null,
      by_owner: true,
    },
    {
      source: "import",
      status: "pending",
      author_name: "Linus",
      text: "Fast",
      avatar_type: null,
      by_owner: true,
    },
  ]);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(PHONE.width);
});

test("another site cannot add or import through the owner's browser", async ({ page }) => {
  await signIn(page);
  const slug = await newProject(page);
  const [p] = await query<{ id: string }>("select id from project where slug = $1", [slug]);
  const headers = { origin: "https://evil.example" };
  const added = await page.request.post(`${app}/api/projects/${p?.id}/testimonials`, {
    headers,
    multipart: {
      rating: "5",
      text: "Fake",
      name: "Fake",
      permission: "yes",
      submitKey: crypto.randomUUID(),
    },
  });
  expect(added.status()).toBe(403);
  const imported = await page.request.post(`${app}/api/projects/${p?.id}/testimonials/import`, {
    headers,
    multipart: {
      permission: "yes",
      importKey: crypto.randomUUID(),
      file: { name: "t.csv", mimeType: "text/csv", buffer: Buffer.from("name,text,rating\nA,B,5") },
    },
  });
  expect(imported.status()).toBe(403);
  expect(await own(slug)).toEqual([]);
});

test("the approval queue: approve in bulk, reject, move back, and delete with its photo", async ({
  page,
}) => {
  await signIn(page);
  const slug = await newProject(page);
  await page.goto(`${app}/dashboard/projects/${slug}/testimonials`, { waitUntil: "networkidle" });
  await openAdd(page, "From a CSV file");
  const file = page.getByRole("form", { name: "Import testimonials" });
  await file.getByRole("checkbox", { name: /^I have permission from each person/ }).check();
  await file.getByLabel("CSV file").setInputFiles({
    name: "three.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("name,text,rating\nAda,Good,5\nGrace,Great,4\nLinus,Fine,3\n"),
  });
  await file.getByRole("button", { name: "Import" }).click();
  await expect(file.getByText("Imported 3 testimonials.", { exact: false })).toBeVisible();
  await closeAdd(page);

  const tabs = page.getByRole("navigation", { name: "Filter testimonials" });
  const list = page.getByTestId("owner-testimonials");
  await expect(tabs.getByRole("link", { name: "Waiting 3" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  // Two at once, by their checkboxes.
  await list.getByRole("checkbox", { name: "Select the testimonial of Ada" }).check();
  await list.getByRole("checkbox", { name: "Select the testimonial of Grace" }).check();
  const chosen = page.getByRole("region", { name: "Selected testimonials" });
  await expect(chosen.getByText("2 selected")).toBeVisible();
  await chosen.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Approved 2 testimonials.")).toBeVisible();
  await expect(tabs.getByRole("link", { name: "Waiting 1" })).toBeVisible();
  await expect(tabs.getByRole("link", { name: "Approved 2" })).toBeVisible();

  // One by its own button; then from Rejected back to Approved.
  await list.getByRole("button", { name: "Reject the testimonial of Linus" }).click();
  await expect(tabs.getByRole("link", { name: "Rejected 1" })).toBeVisible();
  await expect(page.getByText("Nothing waiting.", { exact: false })).toBeVisible();
  await tabs.getByRole("link", { name: "Rejected 1" }).click();
  await expect(page).toHaveURL(/\?show=rejected$/);
  await list.getByRole("button", { name: "Approve the testimonial of Linus" }).click();
  await expect(tabs.getByRole("link", { name: "Approved 3" })).toBeVisible();
  expect((await own(slug)).map((r) => r.status)).toEqual(["approved", "approved", "approved"]);

  // Delete one with a photo: asked first, then its row and photo link are gone.
  await openAdd(page, "Type it in");
  const add = page.getByRole("form", { name: "Add a testimonial" });
  await add.getByLabel("Their words", { exact: true }).fill("Worth every penny.");
  await add.getByLabel("Their name", { exact: true }).fill("Mallory");
  await add.getByLabel("Rating").selectOption("4");
  await add
    .getByLabel(/^Their photo/)
    .setInputFiles({ name: "m.jpg", mimeType: "image/jpeg", buffer: JPEG });
  await add.getByRole("checkbox", { name: /^I have their permission/ }).check();
  await add.getByRole("button", { name: "Add testimonial" }).click();
  await expect(add.getByText("Added.", { exact: false })).toBeVisible();
  await closeAdd(page);
  await tabs.getByRole("link", { name: "Waiting 1" }).click();
  const [row] = await query<{ id: string }>(
    "select t.id from testimonial t join project p on p.id = t.project_id where p.slug = $1 and t.author_name = 'Mallory'",
    [slug],
  );
  expect((await page.request.get(`${app}/dashboard/avatars/${row?.id}`)).status()).toBe(200);
  const remove = async () => {
    await list.getByRole("button", { name: "More for the testimonial of Mallory" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
  };
  await remove();
  const confirm = page.getByRole("dialog", { name: "Delete the testimonial of Mallory?" });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  expect(await own(slug)).toHaveLength(4);
  await remove();
  await confirm.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Nothing waiting.", { exact: false })).toBeVisible();
  expect(await own(slug)).toHaveLength(3);
  expect((await page.request.get(`${app}/dashboard/avatars/${row?.id}`)).status()).toBe(404);
  // Its photo goes by a files.delete job, queued with the delete.
  const jobs = await query<{ n: number }>(
    "select count(*)::int as n from outbox o join project p on p.workspace_id = o.workspace_id where p.slug = $1 and o.topic = 'files.delete'",
    [slug],
  );
  expect(jobs[0]?.n).toBe(1);
});

test("organising: tags on one and in bulk, search, and filters by rating and tag", async ({
  page,
}) => {
  await signIn(page);
  const slug = await newProject(page);
  const base = `${app}/dashboard/projects/${slug}/testimonials`;
  await page.goto(base, { waitUntil: "networkidle" });
  await openAdd(page, "From a CSV file");
  const file = page.getByRole("form", { name: "Import testimonials" });
  await file.getByRole("checkbox", { name: /^I have permission from each person/ }).check();
  await file.getByLabel("CSV file").setInputFiles({
    name: "four.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "name,text,rating,role\nAda,Onboarding was quick,5,CTO\nGrace,Pricing is fair,4,Founder\nLinus,Support replied fast,3,\nMallory,Fine overall,2,Head of onboarding\n",
    ),
  });
  await file.getByRole("button", { name: "Import" }).click();
  await expect(file.getByText("Imported 4 testimonials.", { exact: false })).toBeVisible();
  await closeAdd(page);

  const tabs = page.getByRole("navigation", { name: "Filter testimonials" });
  const list = page.getByTestId("owner-testimonials");
  const rows = list.locator(":scope > li");
  const row = (name: string) => rows.filter({ hasText: name });
  const search = page.getByLabel("Find a testimonial");
  const clear = page.getByRole("link", { name: "Clear the search and filters" });
  const filter = async (name: string) => {
    await page.getByRole("button", { name: /^Filter/ }).click();
    await page.getByRole("menuitemradio", { name }).click();
    await page.keyboard.press("Escape");
  };
  await expect(rows).toHaveCount(4);

  // One testimonial's tags, typed with commas: written one way. A bad one is refused.
  const editTags = async (name: string) => {
    await list.getByRole("button", { name: `More for the testimonial of ${name}` }).click();
    await page.getByRole("menuitem", { name: "Edit tags" }).click();
  };
  await editTags("Ada");
  const edit = page.getByRole("dialog", { name: "Tags for Ada" });
  await edit.getByLabel("Tags", { exact: true }).fill(" Launch, Pricing  Page, launch ");
  await edit.getByRole("button", { name: "Save tags" }).click();
  await expect(edit).toBeHidden();
  await expect(row("Ada").getByRole("list", { name: "Tags" })).toHaveText(/launch\s*pricing page/);
  await editTags("Grace");
  const graceTags = page.getByRole("dialog", { name: "Tags for Grace" });
  await graceTags.getByLabel("Tags", { exact: true }).fill("c++");
  await graceTags.getByRole("button", { name: "Save tags" }).click();
  await expect(
    graceTags.getByText("Tags use letters, numbers, spaces and hyphens only."),
  ).toBeVisible();
  await graceTags.getByRole("button", { name: "Cancel" }).click();

  // One tag for the ticked ones, picked from the project's tags.
  await list.getByRole("checkbox", { name: "Select the testimonial of Grace" }).check();
  await list.getByRole("checkbox", { name: "Select the testimonial of Linus" }).check();
  await page.getByRole("button", { name: "Add a tag" }).click();
  const add = page.getByRole("dialog", { name: "Add a tag to the selected testimonials" });
  await add.getByRole("button", { name: "launch", exact: true }).click();
  await expect(add.getByLabel("Tag", { exact: true })).toHaveValue("launch");
  await add.getByRole("button", { name: "Add tag" }).click();
  await expect(page.getByText("Added “launch” to 2 testimonials.")).toBeVisible();
  const stored = await query<{ author_name: string; tags: string[] }>(
    "select t.author_name, t.tags from testimonial t join project p on p.id = t.project_id where p.slug = $1 order by t.author_name",
    [slug],
  );
  expect(stored.map((r) => [r.author_name, r.tags])).toEqual([
    ["Ada", ["launch", "pricing page"]],
    ["Grace", ["launch"]],
    ["Linus", ["launch"]],
    ["Mallory", []],
  ]);

  // A tag on a row filters by it; Clear brings them all back.
  await row("Ada").getByRole("link", { name: "Show testimonials tagged pricing page" }).click();
  await expect(page).toHaveURL(`${base}?tag=pricing+page`);
  await expect(rows).toHaveCount(1);
  await clear.click();
  await expect(page).toHaveURL(base);
  await expect(rows).toHaveCount(4);
  // The two ticked before are not ticked again.
  await expect(list.getByRole("checkbox", { checked: true })).toHaveCount(0);

  // Search covers the words and the role; the rating narrows it; the counts follow.
  await search.fill("ONBOARDING");
  await search.press("Enter");
  await expect(page).toHaveURL(`${base}?q=ONBOARDING`);
  await expect(rows).toHaveCount(2);
  await filter("4 and up");
  await expect(page).toHaveURL(`${base}?q=ONBOARDING&rating=4`);
  await expect(rows).toHaveCount(1);
  await expect(tabs.getByRole("link", { name: "Waiting 1" })).toBeVisible();

  // Approving keeps the filters; the Approved tab keeps them too.
  await list.getByRole("button", { name: "Approve the testimonial of Ada" }).click();
  await expect(page.getByText("No testimonials match.")).toBeVisible();
  await expect(page).toHaveURL(`${base}?q=ONBOARDING&rating=4`);
  await tabs.getByRole("link", { name: "Approved 1" }).click();
  await expect(page).toHaveURL(`${base}?show=approved&q=ONBOARDING&rating=4`);
  await expect(row("Ada")).toBeVisible();
  await expect(search).toHaveValue("ONBOARDING");

  // Back to Waiting, cleared, then by the tag menu.
  await tabs.getByRole("link", { name: /^Waiting/ }).click();
  await expect(page).toHaveURL(`${base}?q=ONBOARDING&rating=4`);
  await clear.click();
  await expect(page).toHaveURL(base);
  await expect(rows).toHaveCount(3);
  await filter("launch");
  await expect(page).toHaveURL(`${base}?tag=launch`);
  await expect(rows).toHaveCount(2);
  await expect(row("Mallory")).toHaveCount(0);

  // As a list: the filter stays, long words are cut until pressed; searching keeps the look.
  await page.getByRole("link", { name: "List", exact: true }).click();
  await expect(page).toHaveURL(`${base}?tag=launch&as=list`);
  await expect(rows).toHaveCount(2);
  const words = row("Grace").getByRole("button", { name: "Pricing is fair" });
  await words.click();
  await expect(words).toHaveAttribute("aria-expanded", "true");
  await search.fill("pricing");
  await search.press("Enter");
  await expect(rows).toHaveCount(1);
  await expect(page.getByRole("link", { name: "List", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("more than a page of testimonials: next, then approving all of the last page", async ({
  page,
}) => {
  await signIn(page);
  const slug = await newProject(page);
  await query(
    `insert into testimonial (id, workspace_id, project_id, rating, text, author_name, status, consent_at, created_at)
     select gen_random_uuid(), workspace_id, id, 5, 'Good ' || n, 'Person ' || n, 'pending', now(), now() - make_interval(mins => n)
     from project, generate_series(1, 26) as n where slug = $1`,
    [slug],
  );
  const base = `${app}/dashboard/projects/${slug}/testimonials`;
  await page.goto(base, { waitUntil: "networkidle" });
  const rows = page.getByTestId("owner-testimonials").locator(":scope > li");
  const pages = page.getByRole("navigation", { name: "Pages", exact: true });
  await expect(rows).toHaveCount(24);
  await expect(pages).toContainText("1–24 of 26");
  await pages.getByRole("link", { name: "Next" }).click();
  await expect(page).toHaveURL(`${base}?page=2`);
  await expect(rows).toHaveCount(2);

  // Approving all of the last page shows the one before it, not an empty one.
  await rows.nth(0).getByRole("checkbox").check();
  const chosen = page.getByRole("region", { name: "Selected testimonials" });
  await chosen.getByRole("button", { name: "Select all 2" }).click();
  await chosen.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Approved 2 testimonials.")).toBeVisible();
  await expect(rows).toHaveCount(24);
  await expect(pages).toHaveCount(0);
});
