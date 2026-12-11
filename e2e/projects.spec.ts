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
  await expect(page).toHaveURL(`${app}/dashboard`);
}

const newSlug = () => `e2e-${crypto.randomUUID().slice(0, 8)}`;

// The "New project" card is open on an empty workspace and closes after a create.
async function create(page: Page, name: string, slug: string): Promise<void> {
  await openNewProject(page);
  await projectName(page).fill(name);
  await projectAddress(page).fill(slug);
  await page.getByRole("button", { name: "Create project" }).click();
}

const list = (page: Page) => page.getByRole("table", { name: "Projects" });
const rows = (page: Page) => list(page).locator("tbody tr");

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
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Projects");
  await expect(page).toHaveTitle("Projects · Papertwig");
  await expect(page.getByRole("heading", { name: "No projects yet" })).toBeVisible();

  const slug = newSlug();
  await create(page, "Launch page", ` ${slug.toUpperCase()} `);
  await expect(rows(page)).toHaveCount(1);
  await expect(list(page)).toContainText("Launch page");
  await expect(list(page)).toContainText(`${slug}.localhost:4302`);
  await expect(page.getByRole("heading", { name: "No projects yet" })).toHaveCount(0);
  // The card closes after a create.
  await expect(page.getByRole("region", { name: "New project" })).toHaveCount(0);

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

  // Another user owns the address (Free allows one project, so it cannot be our own).
  const slug = newSlug();
  const other = await browser.newContext();
  const pageB = await other.newPage();
  await signIn(pageB);
  await pageB.goto(PROJECTS);
  await create(pageB, "Theirs", slug);
  await expect(rows(pageB)).toHaveCount(1);
  await other.close();

  await create(page, "Mine", slug);
  await expect(page.getByText("That address is taken. Choose another.")).toBeVisible();
  await expect(slugInput).toHaveValue(slug);
  await expect(page.getByRole("heading", { name: "No projects yet" })).toBeVisible();
});

test("Free plan: a second project is refused with the limit, and what was typed stays", async ({
  page,
}) => {
  await signIn(page);
  await page.goto(PROJECTS);
  await expect(page.getByText("0 of 1", { exact: true })).toBeVisible();
  await expect(page.getByText("Free plan includes 1 project.")).toBeVisible();
  await create(page, "First", newSlug());
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByText("1 of 1", { exact: true })).toBeVisible();

  const second = newSlug();
  await create(page, "Second", second);
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "The Free plan includes 1 project. Delete one to create another." }),
  ).toBeVisible();
  await expect(projectAddress(page)).toHaveValue(second);
  await expect(projectName(page)).toHaveValue("Second");
  await page.reload();
  await expect(rows(page)).toHaveCount(1);
  await expect(list(page)).not.toContainText("Second");
});

test("rename and delete through the row menu and their dialogs", async ({ page }) => {
  await signIn(page);
  await page.goto(PROJECTS);
  const slug = newSlug();
  await create(page, "Old name", slug);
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

  await menu(page, "New name", "Delete");
  await page.getByRole("button", { name: "Delete project" }).click();
  await expect(page.getByRole("heading", { name: "No projects yet" })).toBeVisible();
});

test("a Server Action posted from another site is refused", async ({ page }) => {
  await signIn(page);
  await page.goto(PROJECTS);
  const slug = newSlug();
  const req = await capture(page, () => create(page, "Mine", slug));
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
  await create(page, "A's project", newSlug());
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
  await expect(pageB.getByRole("heading", { name: "No projects yet" })).toBeVisible();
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
  await create(page, "A keeps this", newSlug());
  await expect(list(page)).toContainText("A keeps this");
  let held: Request | undefined;
  await page.route(`${PROJECTS}**`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    held = route.request();
    await route.abort();
  });
  await menu(page, "A keeps this", "Delete");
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
  await create(page, "A project with a fairly long name to wrap", newSlug());
  await expect(rows(page)).toHaveCount(1);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});
