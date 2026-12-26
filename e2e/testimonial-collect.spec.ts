import { expect, type Page, test } from "@playwright/test";
import {
  humanChecked,
  openNewProject,
  PHONE,
  projectAddress,
  projectName,
  query,
  signIn,
  subscribe,
} from "./form-helpers";
import { app, uniqueIp } from "./sign-in-helpers";

// Phase 10: the page where customers leave a testimonial, as its owner sets it. Its words,
// questions, theme and logo save by themselves, show in the preview beside them and on the
// public page; the logo is a paid feature, refused by the server too.

const LOGO = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR42mP4dNAPK2IYWhIARbaAQduE16MAAAAASUVORK5CYII=",
  "base64",
);

async function collectTab(page: Page): Promise<string> {
  const slug = `e2e-${crypto.randomUUID().slice(0, 8)}`;
  await page.goto(`${app}/dashboard/projects`);
  await openNewProject(page);
  await projectName(page).fill("Acme");
  await projectAddress(page).fill(slug);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/projects/${slug}`);
  await openCollect(page, slug);
  return slug;
}
const openCollect = (page: Page, slug: string) =>
  page.goto(`${app}/dashboard/projects/${slug}/testimonials/collect`, { waitUntil: "networkidle" });
const saved = (page: Page) => page.locator('[role="status"][data-state="saved"]');

test("the owner sets the page's words, questions, theme and logo; visitors get it", async ({
  page,
  context,
}) => {
  test.slow();
  await signIn(page);
  await subscribe(page);
  const slug = await collectTab(page);
  const url = `http://${slug}.localhost:4302/testimonial`;

  await page.getByRole("switch", { name: "Collect testimonials" }).click();
  await expect(page.getByRole("link", { name: /^Open/ })).toBeVisible();

  const settings = page.locator('[data-tool="testimonials"]');
  await settings.getByLabel("Title").first().fill("How was working with us?");
  await settings.getByLabel("Intro").fill("Two minutes is plenty.");
  await settings.getByRole("switch", { name: "Role or company" }).click();
  await settings.getByRole("switch", { name: "Video link" }).click();
  await settings.getByRole("radio", { name: "Forest" }).check({ force: true });
  const preview = page.getByRole("region", { name: "Preview" });
  await expect(preview.getByText("How was working with us?")).toBeVisible();
  await expect(preview.getByText("Video link")).toHaveCount(0);

  // Writing the thank-you shows the thank-you page.
  await settings.getByLabel("Message").fill("You made our day.");
  await expect(preview.getByText("You made our day.")).toBeVisible();
  await expect(preview.getByText("How was working with us?")).toHaveCount(0);

  await settings
    .getByLabel("Upload logo")
    .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: LOGO });
  await expect(settings.getByRole("img", { name: "Your logo" })).toBeVisible();
  await expect(saved(page)).toBeVisible();

  // Saved: still there after a reload.
  await openCollect(page, slug);
  await expect(settings.getByLabel("Title").first()).toHaveValue("How was working with us?");
  await expect(settings.getByRole("switch", { name: "Role or company" })).not.toBeChecked();
  await expect(settings.getByRole("radio", { name: "Forest" })).toBeChecked();

  const visitor = await context.newPage();
  const ip = uniqueIp();
  await visitor.route(`${new URL(url).origin}/**`, (route) =>
    route.continue({ headers: { ...route.request().headers(), "cf-connecting-ip": ip } }),
  );
  await visitor.setViewportSize(PHONE);
  await visitor.goto(url, { waitUntil: "networkidle" });
  await expect(visitor).toHaveTitle("How was working with us? · Acme");
  await expect(visitor.getByRole("heading", { name: "How was working with us?" })).toBeVisible();
  await expect(visitor.getByText("Two minutes is plenty.")).toBeVisible();
  const logo = visitor.getByTestId("form-logo");
  await expect(logo).toBeVisible();
  expect(await logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(8);
  const form = visitor.getByTestId("testimonial-form");
  await expect(form.getByLabel(/^Role or company/)).toHaveCount(0);
  await expect(form.getByLabel(/^Video link/)).toHaveCount(0);
  await form.getByLabel("5 of 5 stars").check();
  await form.getByLabel("Your testimonial").fill("Quick and kind.");
  await form.getByLabel("Your name").fill("Ada Lovelace");
  await form
    .getByLabel("I agree to Acme publishing my testimonial with my name and photo.")
    .check();
  await humanChecked(visitor);
  await form.getByRole("button", { name: "Send testimonial" }).click();
  await expect(visitor.getByText("You made our day.")).toBeVisible();
  expect(
    await query(
      "select t.text from testimonial t join project p on p.id = t.project_id where p.slug = $1",
      [slug],
    ),
  ).toEqual([{ text: "Quick and kind." }]);

  // Taken off again: its file is not found either.
  const src = (await logo.count()) > 0 ? await logo.getAttribute("src") : null;
  await settings.getByRole("button", { name: "Remove the logo" }).click();
  await expect(settings.getByLabel("Upload logo")).toBeAttached();
  expect((await visitor.request.get(`${new URL(url).origin}${src}`)).status()).toBe(404);
});

test("on the free plan the logo asks to upgrade, and the server refuses one", async ({ page }) => {
  await signIn(page);
  const slug = await collectTab(page);
  await expect(page.getByRole("link", { name: "Upgrade for your own logo" })).toBeVisible();
  await expect(page.getByLabel("Upload logo")).toHaveCount(0);
  const [project] = await query<{ id: string }>("select id from project where slug = $1", [slug]);
  const refused = await page.request.post(`${app}/api/projects/${project?.id}/testimonials/logo`, {
    headers: { origin: app },
    multipart: { file: { name: "logo.png", mimeType: "image/png", buffer: LOGO } },
  });
  expect(refused.status()).toBe(403);
  expect(await refused.json()).toEqual({
    ok: false,
    message: "Your own logo is on the paid plans.",
  });
});
