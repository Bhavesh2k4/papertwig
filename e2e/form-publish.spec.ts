import { expect, type Page, test } from "@playwright/test";
import {
  clearForm,
  openNewForm,
  openNewProject,
  openTab,
  pickType,
  projectAddress,
  projectName,
  publish,
} from "./form-helpers";
import { app, magicLinkFor, requestLink, uniqueEmail, uniqueIp } from "./sign-in-helpers";

// Phase 3 slice 5: publish a form and open it on its project's pages host. The local build
// serves pages at http://<project>.localhost:4302 (PAGES_URL in secrets/.env); Chromium
// resolves *.localhost to this machine. No jobs Worker runs here, so the live page reads
// versions from Postgres (KV's fallback); the KV path has unit tests.

const FORMS = `${app}/dashboard/forms`;

async function signIn(page: Page): Promise<void> {
  const ip = uniqueIp();
  await page.setExtraHTTPHeaders({ "cf-connecting-ip": ip });
  const email = uniqueEmail("e2e-publish");
  expect((await requestLink(page.request, email, ip)).status()).toBe(303);
  await page.goto(await magicLinkFor(email));
  await expect(page).toHaveURL(`${app}/dashboard/projects`);
}

/** A project with a new slug and a form called `name` in it; ends in the builder. */
async function newForm(page: Page, name: string): Promise<{ project: string; url: string }> {
  const project = `e2e-${crypto.randomUUID().slice(0, 8)}`;
  await page.goto(`${app}/dashboard/projects`);
  await openNewProject(page);
  await projectName(page).fill("Site");
  await projectAddress(page).fill(project);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/projects/${project}`);
  return { project, url: await addForm(page, name) };
}

async function addForm(page: Page, name: string): Promise<string> {
  await page.goto(FORMS);
  await (await openNewForm(page)).getByLabel("Name", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Create form" }).click();
  await expect(page).toHaveURL(new RegExp(`^${FORMS}/[0-9a-f-]{36}$`));
  await clearForm(page);
  return page.url();
}

const saved = (page: Page) =>
  expect(page.locator("p[role=status][data-state]")).toHaveAttribute("data-state", "saved");

async function addEmail(page: Page, label: string): Promise<void> {
  await pickType(page, "Email");
  await page.getByLabel("Question title").fill(label);
  await saved(page);
}

const publishButton = (page: Page) => page.getByRole("button", { name: /^Publish/ });

test("publish, open the live page, edit, republish; old versions stay as they were", async ({
  page,
  context,
}) => {
  await signIn(page);
  const { project } = await newForm(page, "Wait list");
  const live = `http://${project}.localhost:4302/wait-list`;

  // Draft only: the address is not live yet.
  const before = await context.newPage();
  expect((await before.goto(live))?.status()).toBe(404);
  await expect(before.getByRole("heading", { name: "Page not found" })).toBeVisible();

  // An empty form is refused by the server, with the reason on the problems list.
  await saved(page);
  await publishButton(page).click();
  await expect(page.getByRole("list", { name: "Problems" })).toContainText(
    "Add at least one question before publishing.",
  );

  await addEmail(page, "Your email");
  await publishButton(page).click();
  await expect(page.getByRole("button", { name: "Published" })).toBeVisible();
  await expect(page.getByText("Live", { exact: true })).toBeVisible(); // the bar's badge
  await openTab(page, "Share");
  await expect(page.getByText("Live · version 1")).toBeVisible();
  await expect(page.getByText(`${project}.localhost:4302/wait-list`)).toBeVisible();
  const link = page.getByRole("link", { name: /^Open the form/ });
  // Through the app's /open route, which keeps the owner's visit out of analytics (Phase 5
  // slice 7); followed at the end, since it sets the pages host's own cookie.
  await expect(link).toHaveAttribute("href", `${new URL(page.url()).pathname}/open`);
  await expect(publishButton(page)).toBeDisabled(); // nothing new to publish

  // The live page, on its own host: the app's session cookie is not sent there.
  const visitor = await context.newPage();
  const cookies: string[] = [];
  // Only the live host's requests: Turnstile's keep going after the test ends.
  visitor.on("request", async (r) => {
    if (!r.url().startsWith(live)) return;
    const c = await r.headerValue("cookie");
    if (c) cookies.push(c);
  });
  const res = await visitor.goto(live);
  expect(res?.status()).toBe(200);
  expect(res?.headers()["x-frame-options"]).toBe("DENY");
  expect(res?.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  await expect(visitor).toHaveTitle("Wait list");
  await expect(visitor.getByRole("heading", { name: "Wait list" })).toBeVisible();
  await expect(visitor.getByLabel("Your email")).toBeVisible();
  expect(cookies).toEqual([]);

  // Editing the draft does not change the live page until it is published again.
  await openTab(page, "Build");
  await page.getByLabel("Question title").fill("Work email");
  await saved(page);
  await expect(publishButton(page)).toHaveText("Publish changes");
  await visitor.reload();
  await expect(visitor.getByLabel("Your email")).toBeVisible();

  await publishButton(page).click();
  await expect(page.getByRole("button", { name: "Published" })).toBeVisible();
  await openTab(page, "Share");
  await expect(page.getByText("Live · version 2")).toBeVisible();
  await expect(page.getByText("Unpublished changes")).toHaveCount(0);
  await visitor.reload();
  await expect(visitor.getByLabel("Work email")).toBeVisible();
  await expect(visitor.getByLabel("Your email")).toHaveCount(0);

  // After a reload (on the Share tab: the address follows the tab) the builder still knows
  // version 2 is live and up to date.
  await page.reload();
  await expect(page).toHaveURL(/\?tab=share$/);
  await expect(page.getByText("Live · version 2")).toBeVisible();
  // The address opens the live page through the app's /open route.
  const [opened] = await Promise.all([
    context.waitForEvent("page"),
    page.getByRole("link", { name: /^Open the form/ }).click(),
  ]);
  await expect(opened).toHaveURL(live);
  await expect(opened.getByLabel("Work email")).toBeVisible();
  await opened.close();
  await page.goto(FORMS);
  await expect(page.getByRole("table", { name: "Forms" })).toContainText("Live");
});

test("only published forms of a real project are served", async ({ page, context }) => {
  await signIn(page);
  const { project } = await newForm(page, "Signup");
  await addEmail(page, "Email");
  await publish(page);
  await addForm(page, "Draft only");

  const visitor = await context.newPage();
  const host = `http://${project}.localhost:4302`;
  expect((await visitor.goto(`${host}/signup`))?.status()).toBe(200);
  for (const url of [
    `${host}/draft-only`,
    `${host}/nope`,
    `${host}/Signup`,
    `http://e2e-no-such-${crypto.randomUUID().slice(0, 6)}.localhost:4302/signup`,
    `http://www.localhost:4302/signup`,
  ]) {
    expect((await visitor.goto(url))?.status(), url).toBe(404);
  }
  // Hidden fields and other query values do not break the page.
  expect((await visitor.goto(`${host}/signup?ref=abc&x=1`))?.status()).toBe(200);
});

test("deleting a published form takes its page down", async ({ page, context }) => {
  await signIn(page);
  const { project } = await newForm(page, "Gone soon");
  await addEmail(page, "Email");
  await publish(page);
  const visitor = await context.newPage();
  const url = `http://${project}.localhost:4302/gone-soon`;
  expect((await visitor.goto(url))?.status()).toBe(200);

  await page.goto(FORMS);
  await page.getByRole("button", { name: "More actions for Gone soon" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete form" }).click();
  // Not the list's count: while the dialog is open the list is hidden from the
  // accessibility tree, so that would pass before the delete ran.
  await expect(page.getByText("No forms yet")).toBeVisible();
  expect((await visitor.goto(url))?.status()).toBe(404);
});

test("the live page fits a phone and a desktop", async ({ page, context }) => {
  await signIn(page);
  const { project } = await newForm(page, "Phone check");
  await addEmail(page, "Email");
  await publish(page);
  const visitor = await context.newPage();
  for (const width of [390, 1440]) {
    await visitor.setViewportSize({ width, height: 844 });
    await visitor.goto(`http://${project}.localhost:4302/phone-check`);
    await expect(visitor.getByLabel("Email")).toBeVisible();
    const overflow = await visitor.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `sideways scroll at ${width}px`).toBe(0);
  }
});
