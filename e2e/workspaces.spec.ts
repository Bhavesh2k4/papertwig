import { expect, type Page, test } from "@playwright/test";
import { PHONE, query, signIn, subscribe } from "./form-helpers";
import { app } from "./sign-in-helpers";

// Phase 6b slice 2: more workspaces. The sidebar's workspace menu makes one (up to the
// plan's limit, here Starter's 3), lists them to switch between, and tags those joined as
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
  await subscribe(page, "starter");
  await page.reload(); // the menu learns the new plan's room on the next load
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

test("past the plan's limit, New workspace says so and points to the plans", async ({ page }) => {
  await signIn(page);
  const userId = await subscribe(page, "starter");
  // Two more owned workspaces make Starter's 3.
  for (const name of ["Client A", "Client B"]) {
    const id = crypto.randomUUID();
    await query(
      `with o as (insert into organization (id, name, slug, created_at) values ($1, $2, $1, now()))
       insert into member (id, organization_id, user_id, role, created_at)
       values ($3, $1, $4, 'owner', now())`,
      [id, name, crypto.randomUUID(), userId],
    );
  }
  await page.reload();
  await openMenu(page);
  await page.getByRole("menuitem", { name: "New workspace" }).click();
  const dialog = page.getByRole("dialog", { name: "New workspace" });
  await expect(dialog).toContainText("Your plan allows 3 workspaces and you own 3.");
  await expect(dialog.getByLabel("Name")).toHaveCount(0);
  await dialog.getByRole("link", { name: "See plans" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/settings/plan`);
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
