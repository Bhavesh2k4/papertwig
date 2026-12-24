import { expect, type Page, test } from "@playwright/test";
import { PHONE, query, signIn, subscribe, userIdOf } from "./form-helpers";
import { app } from "./sign-in-helpers";

// Phase 6b slice 2: more workspaces. The sidebar's workspace menu makes one (up to 20
// on every plan; owner, 2026-12-24), lists them to switch between, and tags those joined as
// "Member". The open one is remembered in the login session. Limits and two creates at
// once are proven in packages/db/src/workspace.db.test.ts.

const menuButton = (page: Page) => page.getByTestId("sidebar-workspace");

// The menu, once the page has hydrated (a click before then does nothing).
async function openMenu(page: Page) {
  await expect(async () => {
    if (!(await page.getByRole("menu").isVisible())) await menuButton(page).click();
    await expect(page.getByRole("menu")).toBeVisible({ timeout: 1000 });
  }).toPass();
}

async function makeWorkspace(page: Page, name: string) {
  await openMenu(page);
  await page.getByRole("menuitem", { name: "New workspace" }).click();
  const dialog = page.getByRole("dialog", { name: "New workspace" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByRole("button", { name: "Make workspace" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/projects`);
  await expect(menuButton(page)).toContainText(name);
  await expect(dialog).toBeHidden();
}

async function switchTo(page: Page, name: string) {
  await openMenu(page);
  await page.getByRole("menuitem", { name }).click();
  await expect(menuButton(page)).toContainText(name);
}

test("make a workspace and switch between them", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await makeWorkspace(page, "Client A");
  // A new workspace starts empty, on Projects.
  await expect(page.getByRole("heading", { name: "Create your first project" })).toBeVisible();

  await openMenu(page);
  const items = page.getByRole("menu").getByRole("menuitem");
  await expect(items.filter({ hasText: "My workspace" })).toBeVisible();
  await expect(
    items.filter({ hasText: "Client A" }).getByRole("img", { name: "Open" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();

  await switchTo(page, "My workspace");
  // Remembered by this login, across a reload.
  await page.reload();
  await expect(menuButton(page)).toContainText("My workspace");
});

test("someone who owns 20 workspaces is told so, on any plan", async ({ page }) => {
  await signIn(page);
  const userId = await userIdOf(page);
  await query(
    `with o as (
       insert into organization (id, name, slug, created_at)
       select $1 || '-' || n, 'Client ' || n, $1 || '-' || n, now() from generate_series(1, 19) as n
       returning id
     )
     insert into member (id, organization_id, user_id, role, created_at)
     select 'm-' || id, id, $1, 'owner', now() from o`,
    [userId],
  );
  await page.reload();
  await openMenu(page);
  await page.getByRole("menuitem", { name: "New workspace" }).click();
  const dialog = page.getByRole("dialog", { name: "New workspace" });
  await expect(dialog).toContainText(
    "You can own up to 20 workspaces. Delete one to make another.",
  );
  await expect(dialog.getByLabel("Name")).toHaveCount(0);
  await expect(dialog.getByRole("link", { name: "See plans" })).toHaveCount(0);
});

test("390px: a joined workspace is tagged Member and opens", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await signIn(page);
  const userId = await subscribe(page, "starter");
  // Someone else's workspace this person belongs to (invites arrive in slice 3).
  const [owner, workspace] = [crypto.randomUUID(), crypto.randomUUID()];
  await query(
    `with u as (insert into "user" (id, name, email, email_verified)
                values ($1, 'Owner', $1 || '@example.test', true)),
          o as (insert into organization (id, name, slug, created_at)
                values ($2, 'Shared Co', $2, now()))
     insert into member (id, organization_id, user_id, role, created_at)
     values ($3, $2, $1, 'owner', now()), ($4, $2, $5, 'member', now())`,
    [owner, workspace, crypto.randomUUID(), crypto.randomUUID(), userId],
  );
  await page.reload();
  await page.getByRole("button", { name: "Open menu" }).click();
  await openMenu(page);
  const shared = page.getByRole("menuitem", { name: /Shared Co/ });
  await expect(shared).toContainText("Member");
  await expect(
    page.getByRole("menuitem").filter({ hasText: "My workspace" }).getByText("Member"),
  ).toHaveCount(0);
  await shared.click();
  await expect(page).toHaveURL(`${app}/dashboard/projects`);
  // The sheet closes once the other workspace is open.
  await expect(page.getByRole("dialog", { name: "Menu" })).toBeHidden();
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(menuButton(page)).toContainText("Shared Co");
});
