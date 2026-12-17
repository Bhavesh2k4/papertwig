import { type Browser, expect, type Page, test } from "@playwright/test";
import { openNewProject, PHONE, projectAddress, projectName, query, signIn } from "./form-helpers";
import { app } from "./sign-in-helpers";

// Phase 6b slice 3a: the member role and Settings › People. Invites arrive in slice 3b, so
// a member is added here with SQL. The server's own refusals are guarded by
// apps/app/app/dashboard/owner-only.test.ts (every action named, owner-only ones checked);
// these check what a member sees, the export routes, removing and leaving.

const menuButton = (page: Page) => page.getByTestId("sidebar-workspace");

async function userIdOf(page: Page): Promise<string> {
  const cookie = (await page.context().cookies()).find(
    (c) => c.name === "__Secure-better-auth.session_token",
  );
  const token = decodeURIComponent(cookie?.value ?? "").split(".")[0];
  const [row] = await query<{ id: string }>("select user_id as id from session where token = $1", [
    token,
  ]);
  if (!row) throw new Error("not signed in");
  return row.id;
}

// Priya's workspace with a project, and Sam in it as a member with it open.
async function team(page: Page, browser: Browser) {
  await signIn(page);
  const slug = `e2e-${crypto.randomUUID().slice(0, 8)}`;
  await openNewProject(page);
  await projectName(page).fill("Acme");
  await projectAddress(page).fill(slug);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/projects/${slug}`);
  const [ws] = await query<{ id: string }>(
    "select organization_id as id from member where user_id = $1 and role = 'owner'",
    [await userIdOf(page)],
  );
  if (!ws) throw new Error("no workspace");
  await query("update organization set name = 'Priya Co' where id = $1", [ws.id]);

  const sam = await (await browser.newContext()).newPage();
  await signIn(sam);
  const samId = await userIdOf(sam);
  await query(
    `insert into member (id, organization_id, user_id, role, created_at)
     values ($1, $2, $3, 'member', now())`,
    [crypto.randomUUID(), ws.id, samId],
  );
  await query("update session set active_organization_id = $1 where user_id = $2", [ws.id, samId]);
  await sam.reload();
  await expect(menuButton(sam)).toContainText("Priya Co");
  return { sam, slug };
}

test("a member works in the workspace but never reaches the owner's things", async ({
  page,
  browser,
}) => {
  const { sam, slug } = await team(page, browser);

  await menuButton(sam).click();
  const menu = sam.getByRole("menu");
  await expect(menu).toContainText("Free plan · 2 people");
  await expect(menu.getByRole("menuitem", { name: "Invite people" })).toHaveCount(0);
  await expect(menu.getByRole("menuitem", { name: "Plan and usage" })).toHaveCount(0);
  await sam.keyboard.press("Escape");

  // Settings: General and People only; the owner's pages send a member back.
  await sam.goto(`${app}/dashboard/settings`);
  const tabs = sam.getByRole("navigation", { name: "Settings sections" }).getByRole("link");
  await expect(tabs).toHaveText(["General", "People"]);
  await expect(sam.getByRole("button", { name: "Delete workspace" })).toHaveCount(0);
  for (const path of ["plan", "webhooks"]) {
    await sam.goto(`${app}/dashboard/settings/${path}`);
    await expect(sam).toHaveURL(`${app}/dashboard/settings`);
  }

  // Projects: rename, but no delete; its settings have no custom domain or danger zone.
  await sam.goto(`${app}/dashboard/projects`);
  await sam.getByRole("button", { name: "More actions for Acme" }).click();
  await expect(sam.getByRole("menuitem", { name: "Rename" })).toBeVisible();
  await expect(sam.getByRole("menuitem", { name: /Delete/ })).toHaveCount(0);
  await sam.keyboard.press("Escape");
  await sam.goto(`${app}/dashboard/projects/${slug}/settings`);
  await expect(sam.getByRole("heading", { name: "Project", exact: true })).toBeVisible();
  await expect(sam.getByText("Danger zone")).toHaveCount(0);
  await expect(sam.getByText("Custom domain")).toHaveCount(0);

  // Exports are refused by the server, not only hidden.
  const form = crypto.randomUUID();
  for (const path of [
    "/dashboard/settings/export",
    `/dashboard/forms/${form}/responses/export`,
    `/dashboard/forms/${form}/waitlist/export`,
  ]) {
    expect((await sam.request.get(`${app}${path}`, { maxRedirects: 0 })).status()).toBe(403);
  }
});

test("the owner removes a member", async ({ page, browser }) => {
  const { sam } = await team(page, browser);
  await page.goto(`${app}/dashboard/settings/people`);
  await expect(page.getByRole("heading", { name: "2 people" })).toBeVisible();
  await page.getByRole("button", { name: /^Remove/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading")).toHaveText(/^Remove .+\?$/);
  await dialog.getByRole("button", { name: "Remove" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { name: "1 person" })).toBeVisible();

  // Sam is back in a workspace of his own.
  await sam.goto(`${app}/dashboard/projects`);
  await expect(sam.getByRole("heading", { name: "Create your first project" })).toBeVisible();
  await expect(menuButton(sam)).toContainText("My workspace");
});

test("390px: a member leaves", async ({ page, browser }) => {
  const { sam } = await team(page, browser);
  await sam.setViewportSize(PHONE);
  await sam.goto(`${app}/dashboard/settings/people`);
  await expect(sam.getByText("(you)")).toBeVisible();
  await expect(sam.getByRole("button", { name: /^Remove/ })).toHaveCount(0);
  await sam.getByRole("button", { name: "Leave workspace" }).click();
  await sam.getByRole("dialog").getByRole("button", { name: "Leave workspace" }).click();
  await expect(sam).toHaveURL(`${app}/dashboard/projects`);
  await expect(sam.getByRole("heading", { name: "Create your first project" })).toBeVisible();

  await page.goto(`${app}/dashboard/settings/people`);
  await expect(page.getByRole("heading", { name: "1 person" })).toBeVisible();
});
