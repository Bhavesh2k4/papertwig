import { expect, type Page, type Request, test } from "@playwright/test";
import { openNewProject, projectAddress, projectName } from "./form-helpers";
import { app, magicLinkFor, requestLink, uniqueEmail, uniqueIp } from "./sign-in-helpers";

// Phase 2 slices 2 and 3: workspace on first sign-in, project create, rename, delete, and
// another user replaying A's rename or delete. Each test signs in a new user, so it starts
// with an empty workspace.

const PROJECTS = `${app}/dashboard/projects`;

async function signIn(page: Page): Promise<void> {
  const ip = uniqueIp();
  await page.setExtraHTTPHeaders({ "cf-connecting-ip": ip });
  const email = uniqueEmail("e2e-projects");
  expect((await requestLink(page.request, email, ip)).status()).toBe(303);
  await page.goto(await magicLinkFor(email));
  await expect(page).toHaveURL(PROJECTS); // a new workspace opens on Projects
}

const newSlug = () => `e2e-${crypto.randomUUID().slice(0, 8)}`;

// An empty workspace's page is the create form; later, "New project" opens it in a dialog.
async function create(page: Page, name: string, slug: string): Promise<void> {
  await openNewProject(page);
  await projectName(page).fill(name);
  await projectAddress(page).fill(slug);
  await page.getByRole("button", { name: "Create project" }).click();
}

// Creates a project, which opens on its Overview, then goes back to the list.
async function made(page: Page, name: string, slug: string): Promise<void> {
  await create(page, name, slug.trim().toLowerCase());
  await expect(page).toHaveURL(`${PROJECTS}/${slug.trim().toLowerCase()}`);
  // Settled, so the page has hydrated before the next click.
  await page.goto(PROJECTS, { waitUntil: "networkidle" });
}

const list = (page: Page) => page.getByRole("list", { name: "Projects" });
// Each project card's heading is its name.
const rows = (page: Page) => list(page).getByRole("heading", { level: 2 });
const firstProject = (page: Page) =>
  page.getByRole("heading", { name: "Create your first project" });

// Rename or Delete from a project row's ⋯ menu.
async function menu(page: Page, name: string, item: "Rename" | "Delete"): Promise<void> {
  await page.getByRole("button", { name: `More actions for ${name}` }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

// The Server Action request the browser sent, so a test can replay it with other
// credentials or another Origin.
async function capture(page: Page, act: () => Promise<void>): Promise<Request> {
  const [req] = await Promise.all([
    page.waitForRequest((r) => r.method() === "POST" && r.url().startsWith(PROJECTS)),
    act(),
  ]);
  return req;
}

// The captured request's headers with another Origin. Cookies come from the sending
// page's own context, and Playwright sets the length of the new body.
async function headersFrom(req: Request, origin: string): Promise<Record<string, string>> {
  const headers = { ...(await req.allHeaders()), origin };
  delete headers.cookie;
  delete headers["content-length"];
  return headers;
}

async function replay(page: Page, req: Request, origin: string, body?: Buffer) {
  return page.request.post(req.url(), {
    headers: await headersFrom(req, origin),
    data: body ?? req.postDataBuffer() ?? undefined,
    maxRedirects: 0,
  });
}

test("a new user gets a workspace and can create a project", async ({ page }) => {
  await signIn(page);
  await page.goto(PROJECTS);
  await expect(page).toHaveTitle("Projects · Papertwig");
  // The page's name is the top bar's h1; the create form's heading is under it.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("All projects");
  await expect(
    page.getByRole("heading", { level: 2, name: "Create your first project" }),
  ).toBeVisible();

  // The address follows the name until it is typed by hand.
  // (Typing before the page is ready fills nothing in, so this retries.)
  await expect(async () => {
    await projectName(page).fill("");
    await projectName(page).fill("Café Launch!");
    await expect(projectAddress(page)).toHaveValue("cafe-launch", { timeout: 500 });
  }).toPass();

  const slug = newSlug();
  await create(page, "Launch page", ` ${slug.toUpperCase()} `);
  // A new project opens on its Overview.
  await expect(page).toHaveURL(`${PROJECTS}/${slug}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Overview");
  await page.goto(PROJECTS);
  await expect(rows(page)).toHaveCount(1);
  await expect(list(page)).toContainText("Launch page");
  await expect(list(page)).toContainText(`${slug}.localhost:4302`);
  await expect(firstProject(page)).toHaveCount(0);
  await expect(page.getByText("1 of 3 projects on Starter")).toBeVisible();

  await page.reload();
  await expect(list(page)).toContainText(`${slug}.localhost:4302`);
});

test("bad, reserved and taken addresses show an error and keep what was typed", async ({
  page,
  browser,
}) => {
  await signIn(page);
  await page.goto(PROJECTS);
  const slugInput = projectAddress(page);

  await create(page, "Admin", "admin");
  await expect(page.getByText("That address is reserved. Choose another.")).toBeVisible();
  await expect(slugInput).toHaveAttribute("aria-invalid", "true");
  await expect(slugInput).toHaveValue("admin");
  await expect(projectName(page)).toHaveValue("Admin");

  await create(page, "Dashes", "a--b");
  await expect(
    page.getByText("Use letters, numbers and single hyphens, not at the start or end."),
  ).toBeVisible();

  // Another user owns the address.
  const slug = newSlug();
  const other = await browser.newContext();
  const pageB = await other.newPage();
  await signIn(pageB);
  await pageB.goto(PROJECTS);
  await made(pageB, "Theirs", slug);
  await expect(rows(pageB)).toHaveCount(1);
  await other.close();

  await create(page, "Mine", slug);
  await expect(page.getByText("That address is taken. Choose another.")).toBeVisible();
  await expect(slugInput).toHaveValue(slug);
  await expect(firstProject(page)).toBeVisible();
});

// Every workspace is on Starter until billing (DECISIONS 2026-12-15); Free's limit is
// covered by the db tests.
test("Starter: at the limit the page says so, and another create is refused", async ({ page }) => {
  await signIn(page);
  await made(page, "First", newSlug());
  await made(page, "Second", newSlug());
  const third = newSlug();
  const req = await capture(page, () => create(page, "Third", third));
  await expect(page).toHaveURL(`${PROJECTS}/${third}`);
  await page.goto(PROJECTS);
  await expect(rows(page)).toHaveCount(3);
  await expect(page.getByText("3 of 3 projects on Starter")).toBeVisible();
  await expect(page.getByText("Need another project?")).toBeVisible();
  await expect(page.getByText("Starter includes 3.", { exact: true })).toBeVisible();
  // Upgrade is a placeholder until billing: it says paid plans are not open yet.
  await page.getByRole("main").getByRole("button", { name: "Upgrade" }).click();
  const soon = page.getByRole("dialog", { name: "Paid plans are coming soon" });
  await expect(soon).toBeVisible();
  await soon.getByRole("button", { name: "OK" }).click();
  await expect(soon).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("button", { name: "New project" })).toHaveCount(0);
  // The sidebar's + (Projects?new=1) opens nothing at the limit.
  await page.goto(`${PROJECTS}?new=1`);
  await expect(rows(page)).toHaveCount(3);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // The server refuses a fourth project even when the create is sent again directly.
  const fourth = newSlug();
  const body = (req.postDataBuffer() ?? Buffer.alloc(0))
    .toString("latin1")
    .replace(/e2e-[0-9a-f]{8}/, fourth);
  const res = await replay(page, req, app, Buffer.from(body, "latin1"));
  expect(res.status()).toBe(200);
  expect(await res.text()).toContain(
    "The Starter plan includes 3 projects. Delete one to create another.",
  );
  await page.reload();
  await expect(rows(page)).toHaveCount(3);
  await expect(list(page)).not.toContainText(fourth);
});

test("rename and delete through the card menu and their dialogs", async ({ page }) => {
  await signIn(page);
  await page.goto(PROJECTS);
  const slug = newSlug();
  await made(page, "Old name", slug);
  await expect(list(page)).toContainText("Old name");

  await menu(page, "Old name", "Rename");
  const rename = page.getByRole("dialog", { name: "Rename project" });
  await expect(rename).toBeVisible();
  await rename.getByLabel("Name").fill("   ");
  await rename.getByRole("button", { name: "Save" }).click();
  await expect(rename.getByText("Enter a name.")).toBeVisible();
  await rename.getByLabel("Name").fill("New name");
  await rename.getByRole("button", { name: "Save" }).click();
  await expect(rename).toHaveCount(0);
  await expect(list(page)).toContainText("New name");
  await expect(list(page)).toContainText(`${slug}.localhost:4302`);

  await menu(page, "New name", "Delete");
  const del = page.getByRole("dialog", { name: "Delete New name?" });
  await expect(del).toContainText(`${slug}.localhost:4302 becomes free`);
  await del.getByRole("button", { name: "Cancel" }).click();
  await expect(del).toHaveCount(0);
  await expect(list(page)).toContainText("New name");

  // Delete stays off until the name is typed exactly.
  await menu(page, "New name", "Delete");
  const confirm = del.getByLabel("Type “New name” to confirm");
  await confirm.fill("new name");
  await expect(del.getByRole("button", { name: "Delete project" })).toBeDisabled();
  await confirm.fill("New name");
  await del.getByRole("button", { name: "Delete project" }).click();
  await expect(firstProject(page)).toBeVisible();
});

test("a Server Action posted from another site is refused", async ({ page }) => {
  await signIn(page);
  await page.goto(PROJECTS);
  const slug = newSlug();
  const req = await capture(page, () => create(page, "Mine", slug));
  await expect(page).toHaveURL(`${PROJECTS}/${slug}`);
  await page.goto(PROJECTS);
  await expect(rows(page)).toHaveCount(1);

  const res = await replay(page, req, "https://evil.example");
  expect(res.status()).toBe(403);
  await page.reload();
  await expect(rows(page)).toHaveCount(1);
});

test("another user's project id reads as not found and is not changed", async ({
  page,
  browser,
}) => {
  // User A makes a project and a rename request for it.
  await signIn(page);
  await page.goto(PROJECTS);
  await made(page, "A's project", newSlug());
  await menu(page, "A's project", "Rename");
  const dialog = page.getByRole("dialog", { name: "Rename project" });
  await dialog.getByLabel("Name").fill("A renamed");
  const renameReq = await capture(page, () => dialog.getByRole("button", { name: "Save" }).click());
  await expect(list(page)).toContainText("A renamed");

  // User B sends the same rename (A's project id) with B's own session.
  const other = await browser.newContext();
  const pageB = await other.newPage();
  await signIn(pageB);
  const body = (renameReq.postDataBuffer() ?? Buffer.alloc(0))
    .toString("latin1")
    .replace("A renamed", "Taken by B");
  const res = await replay(pageB, renameReq, app, Buffer.from(body, "latin1"));
  expect(res.status()).toBe(200);
  expect(await res.text()).toContain("That project no longer exists.");
  await pageB.goto(PROJECTS);
  await expect(firstProject(pageB)).toBeVisible();
  await other.close();

  await page.reload();
  await expect(list(page)).toContainText("A renamed");
  await expect(list(page)).not.toContainText("Taken by B");
});

test("another user replaying a delete of A's project gets not found; the project stays", async ({
  page,
  browser,
}) => {
  // User A asks to delete their project; the request is held back, so it never runs.
  await signIn(page);
  await page.goto(PROJECTS);
  await made(page, "A keeps this", newSlug());
  await expect(list(page)).toContainText("A keeps this");
  let held: Request | undefined;
  await page.route(`${PROJECTS}**`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    held = route.request();
    await route.abort();
  });
  await menu(page, "A keeps this", "Delete");
  await page.getByLabel("Type “A keeps this” to confirm").fill("A keeps this");
  await page.getByRole("button", { name: "Delete project" }).click();
  await expect.poll(() => held).toBeDefined();
  await page.unrouteAll();
  if (!held) throw new Error("Delete request was not captured");

  // User B sends that delete (A's project id) with B's own session.
  const other = await browser.newContext();
  const pageB = await other.newPage();
  await signIn(pageB);
  const res = await replay(pageB, held, app);
  expect(res.status()).toBe(200);
  expect(await res.text()).toContain("That project no longer exists.");
  await other.close();

  await page.goto(PROJECTS);
  await expect(list(page)).toContainText("A keeps this");
});

test("390px: the page fits without sideways scrolling", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(PROJECTS);
  await made(page, "A project with a fairly long name to wrap", newSlug());
  await expect(rows(page)).toHaveCount(1);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});
