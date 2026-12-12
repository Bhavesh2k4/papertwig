import { expect, type Page, test } from "@playwright/test";
import { STATE_FILE } from "./sign-in-helpers";

// Phase 1 slice 4: app shell, on the production build since Phase 2 added sign-in (the
// session comes from auth.setup.ts). /dev/* stays dev only, so the error page is tested
// on the dev server.
const prod = "http://localhost:4301";
const dev = "http://localhost:5173";

// `label`: the sidebar's plain name; `title`: the bird name heading the top bar.
const tools = [
  // The shared user has no project, so Magpie Forms asks for one before its first form.
  {
    path: "/dashboard/forms",
    tool: "forms",
    label: "Forms",
    title: "Magpie Forms",
    empty: /^(Create a project first|No forms yet)$/,
  },
  {
    path: "/dashboard/feedback",
    tool: "feedback",
    label: "Feedback",
    title: "Owl Board",
    empty: "No ideas yet",
  },
  {
    path: "/dashboard/testimonials",
    tool: "testimonials",
    label: "Testimonials",
    title: "Parrot Wall",
    empty: "No testimonials yet",
  },
];

test.describe("production build", () => {
  test("/dev/error is a 404", async ({ page }) => {
    const res = await page.goto(`${prod}/dev/error`);
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Nothing's nested here." })).toBeVisible();
  });

  test("unknown path shows the not-found page with a way home", async ({ page }) => {
    const res = await page.goto(`${prod}/no-such-page`);
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Nothing's nested here.");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.getByText("You asked for")).toBeVisible();
    await expect(page.getByText("localhost:4301/no-such-page")).toBeVisible();
    await page.getByRole("link", { name: "Back to home" }).click();
    await expect(page).toHaveURL(`${prod}/`);
  });

  // A laptop window (browser bars take ~110px of 900), a small laptop, a phone, a phone
  // on its side, on both hosts.
  for (const [width, height] of [
    [1440, 789],
    [1280, 720],
    [390, 664],
    [844, 390],
  ] as const) {
    test(`the not-found page fits ${width}x${height} without scrolling`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      for (const host of [prod, "http://e2e-x.localhost:4302"]) {
        await page.goto(`${host}/no-such-page`);
        const size = await page.evaluate(() => ({
          page: document.documentElement.scrollHeight,
          wide: document.documentElement.scrollWidth,
        }));
        expect(size.page, host).toBeLessThanOrEqual(height);
        expect(size.wide, host).toBeLessThanOrEqual(width);
      }
    });
  }

  test("home page has no dashboard link", async ({ page }) => {
    await page.goto(prod);
    await expect(page.getByRole("link", { name: /dashboard/i })).toHaveCount(0);
  });
});

test.describe("dashboard shell (signed in)", () => {
  test.use({ storageState: STATE_FILE });

  const nav = (page: Page) => page.getByRole("navigation", { name: "Dashboard" });
  // The page's one h1, in the sticky top bar (DECISIONS 2026-12-12).
  const topTitle = (page: Page) => page.locator("div.sticky h1");
  const open = (page: Page, path: string) =>
    page.goto(`${prod}${path}`, { waitUntil: "networkidle" });

  // Nav rows: the tools from the data array (plain names), then Projects and Settings.
  // Forms and Projects show a count after the name.
  const navNames = [/^Forms/, "Feedback", "Testimonials", /^Projects/, "Settings"];

  test("home shows the greeting, the sidebar and the tools", async ({ page }) => {
    const res = await open(page, `/dashboard`);
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      /^(Hello|Good (morning|afternoon|evening))/,
    );
    await expect(page).toHaveTitle("Home · Papertwig");
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(topTitle(page)).toHaveCount(0); // the greeting is Home's heading
    await expect(nav(page).getByRole("link")).toHaveText(navNames);
    await expect(nav(page).locator('[aria-current="page"]')).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Papertwig home" })).toHaveAttribute(
      "href",
      "/dashboard",
    );
    await expect(
      page.getByRole("region", { name: "Your tools" }).getByRole("link", { name: /Magpie Forms/ }),
    ).toHaveAttribute("href", "/dashboard/forms");
  });

  for (const t of tools) {
    test(`${t.title} page uses its tool colour and shows its empty state`, async ({ page }) => {
      await open(page, `${t.path}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
      await expect(topTitle(page)).toHaveText(t.title);
      await expect(page).toHaveTitle(`${t.title} · Papertwig`);
      await expect(page.locator(`main [data-tool="${t.tool}"]`).first()).toBeVisible();
      await expect(page.getByRole("heading", { name: t.empty })).toBeVisible();
      const active = nav(page).locator('[aria-current="page"]');
      await expect(active).toHaveText(new RegExp(`^${t.label}`));
      // The active row has a filled background.
      const bg = await active.evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(bg).not.toBe("rgba(0, 0, 0, 0)");
      await expect(nav(page).locator('[aria-current="page"]')).toHaveCount(1);
    });
  }

  test("nav links move between pages", async ({ page }) => {
    await open(page, `/dashboard`);
    await nav(page).getByRole("link", { name: "Settings" }).click();
    await expect(page).toHaveURL(`${prod}/dashboard/settings`);
    await expect(topTitle(page)).toHaveText("Settings");
    // Client navigation renames the top bar without a reload.
    await nav(page)
      .getByRole("link", { name: /^Projects/ })
      .click();
    await expect(page).toHaveURL(`${prod}/dashboard/projects`);
    await expect(topTitle(page)).toHaveText("Projects");
    await nav(page)
      .getByRole("link", { name: /^Forms/ })
      .click();
    await expect(topTitle(page)).toHaveText("Magpie Forms");
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  });

  test("keyboard reaches every nav item with a visible focus ring", async ({ page }) => {
    await open(page, `/dashboard`);
    await expect(nav(page)).toBeVisible();
    const seen: string[] = [];
    for (let i = 0; i < 14 && seen.length < 5; i++) {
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
    expect(seen.map((text) => text.replace(/\d+$/, ""))).toEqual([
      "Forms",
      "Feedback",
      "Testimonials",
      "Projects",
      "Settings",
    ]);
  });

  test("desktop: the trigger collapses the sidebar and the choice survives a reload", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(page, `/dashboard`);
    const collapse = page.getByRole("button", { name: "Collapse sidebar" });
    await expect(collapse).toHaveAttribute("aria-expanded", "true");
    await collapse.click();
    const expand = page.getByRole("button", { name: "Expand sidebar" });
    await expect(expand).toHaveAttribute("aria-expanded", "false");
    const sidebar = page.locator('[data-slot="sidebar"][data-state]');
    await expect(sidebar).toHaveAttribute("data-state", "collapsed");
    const cookie = (await page.context().cookies()).find((c) => c.name === "sidebar_state");
    expect(cookie?.value).toBe("false");
    expect(cookie?.sameSite).toBe("Lax");
    await page.reload();
    await expect(sidebar).toHaveAttribute("data-state", "collapsed");
    await expect(expand).toBeVisible();
    // Collapsed items still have names (labels stay in the DOM for screen readers).
    await expect(nav(page).getByRole("link", { name: "Feedback" })).toBeVisible();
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
    const trigger = page.getByRole("button", { name: "Open menu" });
    await trigger.click();
    await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
    await expect(nav(page).getByRole("link")).toHaveCount(5);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(trigger).toBeFocused();
    // Choosing a page closes the sheet.
    await trigger.click();
    await nav(page).getByRole("link", { name: "Feedback" }).click();
    await expect(page).toHaveURL(`${prod}/dashboard/feedback`);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(topTitle(page)).toHaveText("Owl Board");
    await expect(topTitle(page)).toBeInViewport();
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
