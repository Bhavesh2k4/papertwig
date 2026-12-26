import { expect, type Page, test } from "@playwright/test";
import {
  openNewProject,
  PHONE,
  projectAddress,
  projectName,
  signIn,
  subscribe,
} from "./form-helpers";
import { app } from "./sign-in-helpers";

// What an owner adds around the feedback board (Phase 10): the Page tab's blocks, saved, then
// on the public Ideas, Roadmap and Changelog. As in feedback.spec.ts, no jobs Worker runs, so
// the board is read from Postgres each time.

/** A blue square, as a logo and as a banner's picture. */
const PICTURE = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR42mOQjb+IFTEMLQkAWqhTQcwKddkAAAAASUVORK5CYII=",
  "base64",
);
const picture = { name: "picture.png", mimeType: "image/png", buffer: PICTURE };

async function openPageTab(page: Page): Promise<string> {
  const slug = `e2e-${crypto.randomUUID().slice(0, 8)}`;
  await page.goto(`${app}/dashboard/projects`);
  await openNewProject(page);
  await projectName(page).fill("Papertwig");
  await projectAddress(page).fill(slug);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/projects/${slug}`);
  const feedback = `${app}/dashboard/projects/${slug}/feedback`;
  await page.goto(feedback, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Open feedback board" }).click();
  await expect(page.getByText("No ideas on the board yet.")).toBeVisible();
  await page.goto(`${feedback}?tab=page`, { waitUntil: "networkidle" });
  return slug;
}

const add = (page: Page, block: string) =>
  page.getByRole("button", { name: block, exact: true }).click();
const field = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true });
const save = (page: Page) => page.getByRole("button", { name: "Save", exact: true });
const saved = (page: Page) => page.getByText("Visitors see changes in a few minutes.");

test("on Free: links, a colour and a footer; no unsafe address; a logo and banners ask to upgrade", async ({
  page,
  context,
}) => {
  test.slow();
  await signIn(page);
  const slug = await openPageTab(page);
  const site = `http://${slug}.localhost:4302`;

  // Nothing at first, there or on the board.
  await expect(save(page)).toBeDisabled();
  await expect(page.getByRole("link", { name: "Upgrade for your own logo" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Upgrade for banners" })).toBeVisible();
  const visitor = await context.newPage();
  await visitor.goto(`${site}/feedback`, { waitUntil: "networkidle" });
  await expect(visitor.getByRole("navigation")).toHaveCount(1);
  await expect(visitor.getByRole("contentinfo")).toHaveCount(0);

  await add(page, "Links");
  await field(page, "Name of link 1").fill("Pricing");
  await field(page, "Address of link 1").fill("javascript:alert(1)");
  await expect(page.getByTestId("preview-board")).toContainText("Pricing");
  await save(page).click();
  await expect(page.getByText("Enter an address, such as papertwig.com/pricing.")).toBeVisible();
  await expect(field(page, "Address of link 1")).toBeFocused();
  await expect(page.getByText("Not saved yet")).toBeVisible();

  // Leaving is asked about first, and staying keeps what was typed.
  const asked = page.waitForEvent("dialog").then(async (d) => {
    await d.dismiss();
    return d.message();
  });
  await page.getByRole("link", { name: "Collect", exact: true }).click();
  expect(await asked).toBe("Leave without saving your changes?");
  await expect(field(page, "Name of link 1")).toHaveValue("Pricing");

  await field(page, "Address of link 1").fill("papertwig.com/pricing");
  await add(page, "Colour");
  await field(page, "Colour").fill("#b3261e");
  await add(page, "Footer");
  await expect(field(page, "Words")).toHaveValue("© Papertwig");
  await save(page).click();
  await expect(saved(page)).toBeVisible();

  await visitor.reload({ waitUntil: "networkidle" });
  const link = visitor.getByRole("link", { name: "Pricing" });
  await expect(link).toHaveAttribute("href", "https://papertwig.com/pricing");
  await expect(link).toHaveAttribute("rel", "nofollow noopener noreferrer");
  await expect(visitor.getByText("© Papertwig")).toBeVisible();
  await expect(visitor.getByRole("button", { name: "Suggest an idea" })).toHaveCSS(
    "background-color",
    "rgb(179, 38, 30)",
  );

  // Taken off again, the board is as it was.
  await page.reload({ waitUntil: "networkidle" });
  await expect(field(page, "Address of link 1")).toHaveValue("papertwig.com/pricing");
  for (const what of ["the links", "the colour", "the footer"]) {
    await page.getByRole("button", { name: `Remove ${what}` }).click();
  }
  await save(page).click();
  await expect(saved(page)).toBeVisible();
  await visitor.reload({ waitUntil: "networkidle" });
  await expect(visitor.getByRole("navigation")).toHaveCount(1);
  await expect(visitor.getByRole("contentinfo")).toHaveCount(0);
});

test("on a paid plan: a logo and a banner at the side, on every page of the board", async ({
  page,
  context,
}) => {
  test.slow();
  await signIn(page);
  await subscribe(page);
  const slug = await openPageTab(page);

  await page.getByLabel("Logo", { exact: true }).setInputFiles(picture);
  await expect(page.getByAltText("Your logo")).toBeVisible();
  await add(page, "Banner");
  await page
    .getByRole("group", { name: "Banner: place" })
    .getByRole("button", { name: "Side" })
    .click();
  await field(page, "Title").fill("Sample sponsor");
  await field(page, "Link").fill("sponsor.example");
  await field(page, "Button").fill("Visit site");
  await page.getByLabel("Picture", { exact: true }).setInputFiles(picture);
  await expect(page.getByAltText("Your picture")).toBeVisible();
  await expect(page.getByTestId("preview-board")).toContainText("Sample sponsor");
  await save(page).click();
  await expect(saved(page)).toBeVisible();

  const visitor = await context.newPage();
  for (const path of ["feedback", "roadmap", "changelog"]) {
    await visitor.goto(`http://${slug}.localhost:4302/${path}`, { waitUntil: "networkidle" });
    const banner = visitor.getByRole("complementary", { name: "Sample sponsor" });
    await expect(banner.getByRole("link", { name: /^Visit site/ })).toHaveAttribute(
      "href",
      "https://sponsor.example",
    );
    for (const image of [visitor.getByTestId("board-logo"), banner.locator("img")]) {
      await expect
        .poll(() => image.evaluate((e) => (e instanceof HTMLImageElement ? e.naturalWidth : 0)))
        .toBe(8);
    }
  }
  // On a phone the side banner goes under the page's own content, which keeps its width.
  await visitor.setViewportSize(PHONE);
  const width = await visitor.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(PHONE.width);
  const [note, side] = await Promise.all([
    visitor.getByText("No updates yet. Check back soon.").boundingBox(),
    visitor.getByTestId("banner-side").boundingBox(),
  ]);
  expect(side?.y).toBeGreaterThan((note?.y ?? 0) + (note?.height ?? 0));
});
