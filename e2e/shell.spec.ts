import { expect, type Page, test } from "@playwright/test";
import { Client } from "pg";
import { openNewProject, projectAddress, projectName, signIn, subscribe } from "./form-helpers";
import { localEnv } from "./sign-in-helpers";

// The app shell (Phase 1 slice 4; sidebar with projects, Phase 5b), on the production
// build. Signed-in tests each sign in their own user. /dev/* stays dev only, so the error
// page is tested on the dev server.
const prod = "http://localhost:4301";
const dev = "http://localhost:5173";

// Sets this month's response count of the workspace that owns `slug` and of its account,
// which the plan's limit counts (Phase 6b slice 1; local database).
async function setResponses(slug: string, count: number): Promise<void> {
  const db = new Client({ connectionString: localEnv().DATABASE_URL });
  await db.connect();
  try {
    const now = new Date();
    const period = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
    await db.query(
      `insert into usage_counter (workspace_id, metric, period, count)
       select workspace_id, 'responses', $2, $3 from project where slug = $1
       on conflict (workspace_id, metric, period) do update set count = excluded.count`,
      [slug, period, count],
    );
    await db.query(
      `insert into account_usage (user_id, metric, period, count)
       select m.user_id, 'responses', $2, $3 from project p
       join member m on m.organization_id = p.workspace_id and m.role = 'owner'
       where p.slug = $1
       on conflict (user_id, metric, period) do update set count = excluded.count`,
      [slug, period, count],
    );
  } finally {
    await db.end();
  }
}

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
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.getByText("There’s nothing at")).toBeVisible();
    await expect(page.getByText("localhost:4301/no-such-page")).toBeVisible();
    await page.getByRole("link", { name: "Go to the home page" }).click();
    await expect(page).toHaveURL(`${prod}/`);
  });

  // A small laptop (a 1440x900 window, ~789 tall inside, adds nothing over it), a phone,
  // a phone on its side, on both hosts.
  for (const [width, height] of [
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
  // Each test signs in its own user (form-helpers), so projects and stars do not leak
  // between tests.
  const projectsNav = (page: Page) => page.getByRole("navigation", { name: "Projects" });
  const projectTabs = (page: Page, project: string) =>
    page.getByRole("navigation", { name: `${project} pages` });
  const crumbs = (page: Page) => page.getByRole("navigation", { name: "Breadcrumb" });
  const open = (page: Page, path: string) =>
    page.goto(`${prod}${path}`, { waitUntil: "networkidle" });

  async function newProject(page: Page, name: string): Promise<string> {
    const slug = `e2e-${crypto.randomUUID().slice(0, 8)}`;
    await open(page, "/dashboard/projects?new=1");
    await openNewProject(page);
    await projectName(page).fill(name);
    await projectAddress(page).fill(slug);
    await page.getByRole("button", { name: "Create project" }).click();
    await expect(page).toHaveURL(`${prod}/dashboard/projects/${slug}`);
    // The Overview goes by the project's name.
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
    return slug;
  }

  test("the not-found page leads back to the dashboard", async ({ page }) => {
    await signIn(page);
    const res = await page.goto(`${prod}/no-such-page`);
    expect(res?.status()).toBe(404);
    await page.getByRole("link", { name: "Go to your dashboard" }).click();
    await expect(page).toHaveURL(`${prod}/dashboard/projects`);
  });

  test("a new workspace opens on Projects, and the sidebar asks for a first project", async ({
    page,
  }) => {
    await signIn(page);
    await expect(page).toHaveURL(`${prod}/dashboard/projects`);
    await expect(page).toHaveTitle("Projects · Papertwig");
    // The top bar holds the page's one h1; the body repeats no title.
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("All projects");
    await expect(
      page.getByRole("heading", { level: 2, name: "Create your first project" }),
    ).toBeVisible();
    await expect(crumbs(page)).toHaveCount(0);
    await expect(projectsNav(page).getByRole("link")).toHaveText(["Create your first project"]);
  });

  test("a project's pages: the tabs, the breadcrumb, one h1 and the tab title", async ({
    page,
  }) => {
    await signIn(page);
    const slug = await newProject(page, "Acme");
    // The sidebar lists projects only; the open one's pages are tabs in the top bar.
    await expect(projectsNav(page).getByRole("link")).toHaveText(["Acme"]);
    await expect(projectsNav(page).getByRole("link", { name: "Acme" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    const tabs = projectTabs(page, "Acme");
    const pages = [
      { label: "Overview", path: "", h1: "Acme", tool: null, empty: null },
      { label: "Forms", path: "/forms", h1: "Pitcher Forms", tool: "forms", empty: "No forms yet" },
      {
        label: "Feedback",
        path: "/feedback",
        h1: "Acorn Feedback",
        tool: "feedback",
        empty: "No feedback board yet",
      },
      {
        label: "Testimonials",
        path: "/testimonials",
        h1: "Dandelion Testimonials",
        tool: "testimonials",
        empty: "No testimonials yet",
      },
      { label: "Settings", path: "/settings", h1: "Project settings", tool: null, empty: null },
    ];
    await expect(tabs.getByRole("link")).toHaveText([
      "Overview",
      "Forms",
      "Feedback",
      "Testimonials",
      "Settings",
    ]);
    for (const p of pages) {
      await tabs.getByRole("link", { name: new RegExp(`^${p.label}`) }).click();
      await expect(page).toHaveURL(`${prod}/dashboard/projects/${slug}${p.path}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(p.h1);
      // Only in the top bar: nothing in the page repeats it as a heading.
      await expect(page.getByRole("heading", { name: p.h1, exact: true })).toHaveCount(1);
      await expect(page).toHaveTitle(`${p.path ? p.h1 : "Overview"} · Papertwig`);
      // Beside the title, the project; the Overview's title is the project itself.
      if (p.path) await expect(crumbs(page)).toHaveText("Acme");
      else await expect(crumbs(page)).toHaveCount(0);
      const current = tabs.locator('[aria-current="page"]');
      await expect(current).toHaveCount(1);
      await expect(current).toHaveText(new RegExp(`^${p.label}`));
      // The current tab is a white cell.
      await expect
        .poll(() => current.evaluate((el) => getComputedStyle(el).backgroundColor))
        .toBe("rgb(255, 255, 255)");
      if (p.tool) await expect(page.locator(`main [data-tool="${p.tool}"]`).first()).toBeVisible();
      if (p.empty) await expect(page.getByRole("heading", { name: p.empty })).toBeVisible();
    }
    // The project in the breadcrumb leads back to its Overview.
    await crumbs(page).getByRole("link", { name: "Acme" }).click();
    await expect(page).toHaveURL(`${prod}/dashboard/projects/${slug}`);
  });

  test("old addresses open the same page of the last project used", async ({ page }) => {
    await signIn(page);
    await subscribe(page, "starter"); // several projects; Starter's limits
    await newProject(page, "First");
    const second = await newProject(page, "Second");
    await open(page, "/dashboard");
    await expect(page).toHaveURL(`${prod}/dashboard/projects/${second}`);
    await open(page, "/dashboard/feedback");
    await expect(page).toHaveURL(`${prod}/dashboard/projects/${second}/feedback`);
    await open(page, "/dashboard/forms?new=1");
    await expect(page).toHaveURL(`${prod}/dashboard/projects/${second}/forms?new=1`);
  });

  test("another workspace's project address is not found", async ({ page, browser }) => {
    await signIn(page);
    const slug = await newProject(page, "Mine");
    const other = await browser.newContext();
    const pageB = await other.newPage();
    await signIn(pageB);
    for (const path of ["", "/forms", "/feedback", "/settings"]) {
      const res = await pageB.goto(`${prod}/dashboard/projects/${slug}${path}`);
      expect(res?.status(), path).toBe(404);
    }
    await other.close();
  });

  test("a star keeps a project first, survives a reload and comes off again", async ({ page }) => {
    await signIn(page);
    await subscribe(page, "starter"); // several projects; Starter's limits
    await newProject(page, "One");
    await newProject(page, "Two");
    await newProject(page, "Three");
    const rows = projectsNav(page).getByRole("link");
    // Opened most recently first.
    await expect(rows).toHaveText(["Three", "Two", "One"]);
    const star = page.getByRole("button", { name: "Star One" });
    await expect(star).toHaveAttribute("aria-pressed", "false");
    // The star shows at once; wait for the server to save it before reloading.
    const saved = () => page.waitForResponse((r) => r.request().method() === "POST");
    let save = saved();
    await star.click();
    await save;
    await expect(star).toHaveAttribute("aria-pressed", "true");
    await expect(rows).toHaveText(["One", "Three", "Two"]);
    await page.reload();
    await expect(rows).toHaveText(["One", "Three", "Two"]);
    save = saved();
    await page.getByRole("button", { name: "Star One" }).click();
    await save;
    await expect(page.getByRole("button", { name: "Star One" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await page.reload();
    await expect(rows).toHaveText(["Three", "Two", "One"]);
  });

  test("the workspace menu: settings links, invites, a new workspace", async ({ page }) => {
    await signIn(page);
    const menuButton = page.getByTestId("sidebar-workspace");
    await expect(menuButton).toContainText("My workspace");
    // The workspace's Sprouts picture, drawn on the server (nothing fetched from DiceBear).
    await expect(menuButton.locator("img")).toHaveAttribute("src", /^data:image\/svg\+xml/);
    // Papertwig's mark comes first and leads to all projects.
    await expect(page.getByRole("link", { name: "Papertwig, all projects" })).toHaveAttribute(
      "href",
      "/dashboard/projects",
    );
    await menuButton.click();
    await expect(page.getByRole("menu")).toContainText("Free plan · just you");
    await page.getByRole("menuitem", { name: "Invite people" }).click();
    await expect(page).toHaveURL(`${prod}/dashboard/settings/people`);
    // Free has no seats (Phase 6b slice 3b; invites.spec.ts).
    await expect(page.getByText("Inviting people needs Starter or Pro.")).toBeVisible();
    await menuButton.click();
    await page.getByRole("menuitem", { name: "New workspace" }).click();
    // On Free too (owner, 2026-12-24; more in workspaces.spec.ts).
    const making = page.getByRole("dialog", { name: "New workspace" });
    await expect(making.getByLabel("Name")).toBeVisible();
    await making.getByRole("button", { name: "Close" }).click();
    await menuButton.click();
    await page.getByRole("menuitem", { name: "Plan and usage" }).click();
    await expect(page).toHaveURL(`${prod}/dashboard/settings/plan`);
  });

  test("⌘K finds a project or a form by name and opens it", async ({ page }) => {
    await signIn(page);
    await subscribe(page, "starter"); // several projects; Starter's limits
    const slug = await newProject(page, "Northwind");
    await newProject(page, "Orbit");
    await page.keyboard.press("ControlOrMeta+k");
    const box = page.getByRole("combobox", { name: "Search projects, forms and pages" });
    await expect(box).toBeFocused();
    await box.fill("north");
    const options = page.getByRole("option");
    await expect(options).toHaveText([/^NNorthwindProject$/]);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`${prod}/dashboard/projects/${slug}`);
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // From the sidebar's button too; nothing found says so; Escape closes.
    await page.getByRole("button", { name: "Search ⌘K" }).click();
    await box.fill("zzz");
    await expect(page.getByText("Nothing matches “zzz”")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("the responses meter warns from 70% and turns red when the month is used up", async ({
    page,
  }) => {
    await signIn(page);
    await subscribe(page, "starter"); // several projects; Starter's limits
    const slug = await newProject(page, "Meter");
    const meter = page.getByRole("progressbar", { name: "Responses this month" });
    const fill = page.locator('[data-slot="progress-indicator"]');
    await expect(fill).toHaveClass(/bg-foreground/);
    const set = (n: number) => setResponses(slug, n);
    await set(7_000);
    await page.reload();
    await expect(fill).toHaveClass(/bg-orange-400/);
    await set(10_000);
    await page.reload();
    await expect(fill).toHaveClass(/bg-destructive/);
    await expect(meter).toHaveAttribute("aria-valuetext", "10,000 of 10,000, limit reached");
    await expect(page.getByText("This month’s responses are used up.")).toBeVisible();
  });

  test("keyboard reaches the project's tabs with a visible focus outline", async ({ page }) => {
    await signIn(page);
    const slug = await newProject(page, "Keys");
    // A fresh load, so focus starts at the top of the page and meets the tabs in order.
    await open(page, `/dashboard/projects/${slug}`);
    const seen: string[] = [];
    for (let i = 0; i < 60 && seen.length < 5; i++) {
      await page.keyboard.press("Tab");
      const info = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el?.closest('nav[aria-label="Keys pages"]')) return null;
        return { text: el.textContent ?? "", outline: getComputedStyle(el).outlineStyle };
      });
      if (info) {
        expect(info.outline).toBe("solid");
        seen.push(info.text.replace(/\d+$/, ""));
      }
    }
    expect(seen).toEqual(["Overview", "Forms", "Feedback", "Testimonials", "Settings"]);
  });

  test("desktop: the button hides the sidebar and the choice survives a reload", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page);
    // The button is in the sidebar's header; the top bar has none while it is open.
    const hide = page
      .locator('[data-slot="sidebar"]')
      .getByRole("button", { name: "Hide sidebar" });
    const show = page.getByRole("button", { name: "Show sidebar" });
    await expect(hide).toHaveAttribute("aria-expanded", "true");
    await expect(show).toHaveCount(0);
    await hide.click();
    // Focus follows to the top bar's button, then back.
    await expect(show).toBeFocused();
    await expect(show).toHaveAttribute("aria-expanded", "false");
    const sidebar = page.locator('[data-slot="sidebar"][data-state]');
    await expect(sidebar).toHaveAttribute("data-state", "collapsed");
    const cookie = (await page.context().cookies()).find((c) => c.name === "sidebar_state");
    expect(cookie?.value).toBe("false");
    expect(cookie?.sameSite).toBe("Lax");
    await page.reload();
    await expect(sidebar).toHaveAttribute("data-state", "collapsed");
    await expect(projectsNav(page)).not.toBeInViewport();
    await show.click();
    await expect(projectsNav(page)).toBeInViewport();
    await expect(hide).toBeFocused();
    await expect(show).toHaveCount(0);
  });

  test("a garbage sidebar cookie leaves the sidebar open", async ({ page, context }) => {
    await context.addCookies([{ name: "sidebar_state", value: "%%junk", url: prod }]);
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page);
    await expect(page.locator('[data-slot="sidebar"][data-state]')).toHaveAttribute(
      "data-state",
      "expanded",
    );
  });

  test("390px: the menu opens as a sheet, Escape closes it and focus returns", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page);
    const slug = await newProject(page, "Phone");
    // A fresh load: just after the create's redirect, the Overview renders a second time
    // and replaces its top bar (each page draws its own), so the menu button pressed in
    // between is gone by the time the menu closes, and focus has nowhere to return.
    await open(page, `/dashboard/projects/${slug}`);
    await expect(projectsNav(page)).toHaveCount(0);
    const trigger = page.getByRole("button", { name: "Open menu" });
    await trigger.click();
    await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
    await expect(projectsNav(page).getByRole("link", { name: "Phone" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(trigger).toBeFocused();
    // The sheet's own button closes it too.
    await trigger.click();
    await page.getByRole("dialog").getByRole("button", { name: "Close menu" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // Choosing a project closes the sheet.
    await open(page, `/dashboard/projects/${slug}/settings`);
    // The open page's tab, last in the row, is scrolled into view.
    const tabs = projectTabs(page, "Phone");
    await expect(tabs.getByRole("link", { name: "Settings" })).toBeInViewport({ ratio: 1 });
    await trigger.click();
    await projectsNav(page).getByRole("link", { name: "Phone" }).click();
    await expect(page).toHaveURL(`${prod}/dashboard/projects/${slug}`);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await tabs.getByRole("link", { name: "Feedback" }).click();
    await expect(page).toHaveURL(`${prod}/dashboard/projects/${slug}/feedback`);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Acorn Feedback");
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
