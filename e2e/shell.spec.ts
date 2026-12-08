import { expect, type Page, test } from "@playwright/test";
import { STATE_FILE } from "./sign-in-helpers";

// Phase 1 slice 4: app shell, on the production build since Phase 2 added sign-in (the
// session comes from auth.setup.ts). /dev/* stays dev only, so the error page is tested
// on the dev server.
const prod = "http://localhost:4301";
const dev = "http://localhost:5173";

const tools = [
  // The shared user has no project, so Magpie Forms asks for one before its first form.
  {
    path: "/dashboard/forms",
    tool: "forms",
    title: "Magpie Forms",
    empty: /^(Create a project first|No forms yet)$/,
  },
  { path: "/dashboard/feedback", tool: "feedback", title: "Owl Board", empty: "No ideas yet" },
  {
    path: "/dashboard/testimonials",
    tool: "testimonials",
    title: "Parrot Wall",
    empty: "No testimonials yet",
  },
];

test.describe("production build", () => {
  test("/dev/error is a 404", async ({ page }) => {
    const res = await page.goto(`${prod}/dev/error`);
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  });

  test("unknown path shows the not-found page with a way home", async ({ page }) => {
    const res = await page.goto(`${prod}/no-such-page`);
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Page not found");
    await page.getByRole("link", { name: "Go to the home page" }).click();
    await expect(page).toHaveURL(`${prod}/`);
  });

  test("home page has no dashboard link", async ({ page }) => {
    await page.goto(prod);
    await expect(page.getByRole("link", { name: /dashboard/i })).toHaveCount(0);
  });
});

test.describe("dashboard shell (signed in)", () => {
  test.use({ storageState: STATE_FILE });

  const nav = (page: Page) => page.getByRole("navigation", { name: "Dashboard" });
  const open = (page: Page, path: string) =>
    page.goto(`${prod}${path}`, { waitUntil: "networkidle" });

  test("home shows the sidebar, page title and tool cards", async ({ page }) => {
    const res = await open(page, `/dashboard`);
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Home");
    await expect(page).toHaveTitle("Home · Papertwig");
    const links = nav(page).getByRole("link");
    await expect(links).toHaveText([
      "Home",
      "Magpie Forms",
      "Owl Board",
      "Parrot Wall",
      "Projects",
      "Settings",
    ]);
    await expect(nav(page).getByRole("link", { name: "Home" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.locator('main [data-tool="forms"] a')).toHaveAttribute(
      "href",
      "/dashboard/forms",
    );
  });

  for (const t of tools) {
    test(`${t.title} page uses its tool colour and shows its empty state`, async ({ page }) => {
      await open(page, `${t.path}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(t.title);
      await expect(page.locator(`main [data-tool="${t.tool}"]`).first()).toBeVisible();
      await expect(page.getByRole("heading", { name: t.empty })).toBeVisible();
      const active = nav(page).locator('[aria-current="page"]');
      await expect(active).toHaveText(t.title);
      // Active item takes the tool's soft colour, not the neutral one.
      const bg = await active.evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(bg).not.toBe("rgba(0, 0, 0, 0)");
      await expect(nav(page).locator('[aria-current="page"]')).toHaveCount(1);
    });
  }

  test("nav links move between pages", async ({ page }) => {
    await open(page, `/dashboard`);
    await nav(page).getByRole("link", { name: "Settings" }).click();
    await expect(page).toHaveURL(`${prod}/dashboard/settings`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
  });

  test("keyboard reaches every nav item with a visible focus ring", async ({ page }) => {
    await open(page, `/dashboard`);
    await expect(nav(page)).toBeVisible();
    const seen: string[] = [];
    for (let i = 0; i < 14 && seen.length < 6; i++) {
      await page.keyboard.press("Tab");
      const info = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el?.closest('nav[aria-label="Dashboard"]')) return null;
        return { text: el.textContent ?? "", shadow: getComputedStyle(el).boxShadow };
      });
      if (info) {
        expect(info.shadow).not.toBe("none");
        seen.push(info.text);
      }
    }
    expect(seen).toEqual([
      "Home",
      "Magpie Forms",
      "Owl Board",
      "Parrot Wall",
      "Projects",
      "Settings",
    ]);
  });

  test("desktop: the trigger collapses the sidebar and the choice survives a reload", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, `/dashboard`);
    const trigger = page.getByRole("button", { name: "Toggle sidebar" });
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    const sidebar = page.locator('[data-slot="sidebar"][data-state]');
    await expect(sidebar).toHaveAttribute("data-state", "collapsed");
    const cookie = (await page.context().cookies()).find((c) => c.name === "sidebar_state");
    expect(cookie?.value).toBe("false");
    expect(cookie?.sameSite).toBe("Lax");
    await page.reload();
    await expect(sidebar).toHaveAttribute("data-state", "collapsed");
    // Collapsed items still have names (labels stay in the DOM for screen readers).
    await expect(nav(page).getByRole("link", { name: "Owl Board" })).toBeVisible();
  });

  test("a garbage sidebar cookie leaves the sidebar open", async ({ page, context }) => {
    await context.addCookies([{ name: "sidebar_state", value: "%%junk", url: prod }]);
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, `/dashboard`);
    await expect(page.locator('[data-slot="sidebar"][data-state]')).toHaveAttribute(
      "data-state",
      "expanded",
    );
  });

  test("390px: the menu opens as a sheet, Escape closes it and focus returns", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, `/dashboard/forms`);
    await expect(nav(page)).toHaveCount(0);
    const trigger = page.getByRole("button", { name: "Toggle sidebar" });
    await trigger.click();
    await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
    await expect(nav(page).getByRole("link")).toHaveCount(6);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(trigger).toBeFocused();
    // Choosing a page closes the sheet.
    await trigger.click();
    await nav(page).getByRole("link", { name: "Owl Board" }).click();
    await expect(page).toHaveURL(`${prod}/dashboard/feedback`);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
  });
});

test.describe("error page (dev server)", () => {
  test.slow(); // the dev server compiles each route on first visit

  test("error page hides the error message and offers a retry", async ({ page }) => {
    await page.goto(`${dev}/dev/error`, { waitUntil: "networkidle" });
    // vinext's dev overlay shows the message to the developer; production has none.
    await page.getByRole("button", { name: "Dismiss" }).click();
    await expect(page.getByRole("heading", { name: "Something went wrong" })).toBeVisible();
    await expect(page.locator("main")).not.toContainText("SECRET-MARKER");
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { name: "Something went wrong" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Go to the home page" })).toHaveAttribute(
      "href",
      "/",
    );
  });
});
