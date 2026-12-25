import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import {
  addQuestion,
  humanChecked,
  newForm,
  openTab,
  openWith,
  PHONE,
  publish,
  saved,
  signIn,
  subscribe,
  visit,
} from "./form-helpers";

// Settings › General (Phase 10): the settings around a sketch of the form, the anonymous
// switch, and the privacy notice link in the form itself.

test("an anonymous form has no question that asks who someone is", async ({ page }) => {
  await signIn(page);
  await newForm(page, "Honest feedback");
  await addQuestion(page, "Email", "Your email");

  // The email question is in the way, and the note names it.
  await openTab(page, "Settings");
  const anonymous = page.getByRole("switch", { name: "Anonymous" });
  await expect(anonymous).toBeDisabled();
  await expect(anonymous).toHaveAccessibleDescription(/Remove “Your email” first\./);

  await openTab(page, "Build");
  await page.getByRole("button", { name: "Question 1 actions" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete question" }).last().click();
  await addQuestion(page, "Long text", "What went wrong?");
  await openTab(page, "Settings");
  await anonymous.click();
  await expect(anonymous).toBeChecked();
  await saved(page);
  await page.reload();
  await expect(anonymous).toBeChecked();

  // In the palette and in a question's type, the ones that ask who they are are off.
  await openTab(page, "Build");
  const palette = page.getByRole("dialog", { name: "Add a question" });
  await openWith(page.getByRole("button", { name: "Add question" }).first(), palette);
  const search = palette.getByRole("combobox", { name: "Search question types" });
  await search.fill("signature");
  await expect(palette.getByRole("option", { name: "Signature" })).toBeDisabled();
  await expect(palette.getByText("Not on an anonymous form.")).toBeVisible();
  await search.press("Enter");
  await expect(palette).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(palette).toBeHidden();
  await page.getByRole("combobox", { name: /^Question type/ }).click();
  await expect(page.getByRole("option", { name: "Email" })).toBeDisabled();
  await page.getByRole("option", { name: "Short text" }).click();
  await saved(page);
  await publish(page);
});

test("the settings change the form, and the privacy link is inside it", async ({
  page,
  context,
}) => {
  await signIn(page);
  const { host } = await newForm(page, "Survey");
  await addQuestion(page, "Short text", "First");
  await addQuestion(page, "Short text", "Second");
  await openTab(page, "Settings");
  await page.getByRole("button", { name: "One question at a time" }).click();
  await page.getByRole("switch", { name: "Navigation arrows" }).click();
  await page
    .getByRole("textbox", { name: "Privacy notice link" })
    .fill("https://papertwig.com/privacy");
  const loading = page.getByRole("switch", { name: "Loading screen" });
  await loading.click();
  await expect(loading).toBeChecked();
  await saved(page);

  // Preview is the form itself, so the link is in it too.
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(
    page.getByRole("dialog").getByRole("link", { name: "Privacy notice" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await publish(page);

  const visitor = await visit(context, `${host}/survey`, PHONE);
  await expect(visitor.locator("form").getByRole("link", { name: "Privacy notice" })).toBeVisible();
  await expect(visitor.getByRole("progressbar")).toBeVisible();
  await visitor.getByRole("textbox", { name: "First" }).fill("One");
  await visitor.getByRole("button", { name: "OK" }).click();
  await expect(visitor.getByRole("button", { name: "Back" })).toBeVisible();
});

test("a form's pages are typed straight in, and visitors see them", async ({ page, context }) => {
  await signIn(page);
  const { host } = await newForm(page, "Pages");
  await addQuestion(page, "Short text", "First");
  await openTab(page, "Settings");
  await page.getByRole("button", { name: "Pages", exact: true }).click();
  const pages = page.getByRole("region", { name: "Pages" });
  await expect(pages.getByRole("textbox", { name: "Page 1 title" })).toHaveValue("Page 1");
  await expect(pages.getByRole("listitem").first()).toContainText("First");
  await expect(pages.getByRole("button", { name: "Delete page 1" })).toBeDisabled();
  await pages.getByRole("textbox", { name: "Page 1 title" }).fill("About you");
  await pages.getByRole("textbox", { name: "Page 1 text" }).fill("Two short questions.");
  await pages.getByRole("button", { name: "Add page" }).click();
  await expect(pages.getByRole("textbox", { name: "Page 2 title" })).toHaveValue("Page 2");
  await expect(pages.getByText("No questions yet")).toBeVisible();
  await pages.getByRole("button", { name: "Delete page 2" }).click();
  await expect(pages.getByRole("textbox", { name: "Page 2 title" })).toHaveCount(0);
  await saved(page);
  await publish(page);

  const visitor = await visit(context, `${host}/pages`, PHONE);
  await expect(visitor.getByText("About you")).toBeVisible();
  await expect(visitor.getByText("Two short questions.")).toBeVisible();
});

test("Emails lists what goes to the owner and to the person answering", async ({ page }) => {
  await signIn(page);
  await newForm(page, "Mail");
  await openTab(page, "Settings");
  await page
    .getByRole("navigation", { name: "Settings" })
    .getByRole("button", { name: "Emails" })
    .click();
  const team = page.getByRole("region", { name: "Team" });
  const visitors = page.getByRole("region", { name: "Visitors" });
  await expect(team.getByText("Daily summary")).toBeVisible();
  await expect(team.getByText("Always on")).toBeVisible();
  // What Free lacks leads to the plans.
  const plans = "/dashboard/settings/plan";
  await expect(team.getByRole("link", { name: "Upgrade" })).toHaveAttribute("href", plans);
  await expect(visitors.getByRole("switch")).toBeDisabled();
  await expect(visitors.getByRole("link", { name: "Upgrade" })).toHaveAttribute("href", plans);
});

test("Access keeps when, who and where", async ({ page }) => {
  await signIn(page);
  await newForm(page, "Doors");
  await openTab(page, "Settings");
  const access = page
    .getByRole("navigation", { name: "Settings" })
    .getByRole("button", { name: "Access" });
  await access.click();
  const when = page.getByRole("region", { name: "Availability" });
  const who = page.getByRole("region", { name: "Visitors" });
  const date = when.getByLabel("Date and time");
  const cap = when.getByRole("spinbutton", { name: "Number of responses" });
  const closes = when.getByRole("switch", { name: "Close on a date" });
  const limits = when.getByRole("switch", { name: "Limit responses" });
  const anySite = page.getByRole("radio", { name: "Any website" });
  await expect(anySite).toBeChecked();
  await expect(date).toHaveCount(0);
  // Switched on, each starts with a value; emptied, it says what to do.
  await closes.click();
  await expect(date).not.toHaveValue("");
  await date.fill("2031-05-06T09:30");
  await limits.click();
  await expect(cap).toHaveValue("100");
  await cap.fill("");
  await expect(when.getByText("Enter a number, or turn this off.")).toBeVisible();
  await cap.fill("25");
  await who.getByRole("switch", { name: "One response per person" }).click();
  await expect(who.getByRole("switch", { name: "Verify email" })).toBeDisabled();
  await page.getByRole("radio", { name: "Only these websites" }).click();
  await expect(page.getByText("Until then, any website can show the form.")).toBeVisible();
  const sites = page.getByRole("textbox", { name: "Websites, one per line" });
  await sites.fill("example.com");
  await saved(page);

  await page.reload();
  await access.click();
  await expect(date).toHaveValue("2031-05-06T09:30");
  await expect(cap).toHaveValue("25");
  await expect(who.getByRole("switch", { name: "One response per person" })).toBeChecked();
  await expect(sites).toHaveValue("example.com");
  await limits.click();
  await closes.click();
  await anySite.click();
  await saved(page);
  await page.reload();
  await access.click();
  await expect(limits).not.toBeChecked();
  await expect(closes).not.toBeChecked();
  await expect(anySite).toBeChecked();
});

test("on a phone the settings are a list with no sideways scroll", async ({ page }) => {
  await signIn(page);
  await newForm(page, "Small");
  await openTab(page, "Settings");
  await page.setViewportSize(PHONE);
  const panel = page.getByRole("region", { name: "General" });
  await expect(panel.getByRole("switch", { name: "Progress bar" })).toBeVisible();
  const right = await panel.evaluate((el) =>
    Math.max(...[...el.querySelectorAll("*")].map((e) => e.getBoundingClientRect().right)),
  );
  expect(right).toBeLessThanOrEqual(PHONE.width);
});

// Settings › Link preview (Phase 10): what is set shows beside it and in the live page's head.
test("the link preview is what the live page tells other sites", async ({ page, context }) => {
  await signIn(page);
  await subscribe(page);
  const { host } = await newForm(page, "Visit");
  await addQuestion(page, "Short text", "Your name");
  await openTab(page, "Settings");
  await page.getByRole("button", { name: "Link preview" }).click();
  const preview = page.getByRole("region", { name: "Preview", exact: true });

  // The title starts as the form's name, and goes back to it when left empty.
  const title = page.getByRole("textbox", { name: "Title" });
  await expect(title).toHaveValue("Visit");
  await title.fill("");
  await expect(title).toHaveValue("");
  await title.blur();
  await expect(title).toHaveValue("Visit");
  await title.fill("How was your visit?");
  await page.getByRole("textbox", { name: "Description" }).fill("Four short questions.");
  await expect(preview).toContainText("How was your visit?");
  await expect(preview).toContainText("Four short questions.");

  // Real pictures: a wide one and a square one, drawn by the browser.
  const art = await context.newPage();
  await art.setContent('<body style="background: linear-gradient(tan 60%, darkolivegreen 60%)">');
  await art.setViewportSize({ width: 1200, height: 630 });
  const wide = await art.screenshot();
  await art.setViewportSize({ width: 64, height: 64 });
  const square = await art.screenshot();
  await art.close();
  const files = page.locator("input[type=file]");
  await files.nth(0).setInputFiles({ name: "wide.png", mimeType: "image/png", buffer: wide });
  await files.nth(1).setInputFiles({ name: "icon.png", mimeType: "image/png", buffer: square });
  await expect(preview.locator("img")).toHaveCount(2);
  for (const img of await preview.locator("img").all()) {
    await expect
      .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth))
      .toBeGreaterThan(0);
  }
  await saved(page);
  await page.screenshot({ path: "test-results/form-link-preview-1440.png" });
  await page.setViewportSize(PHONE);
  await page.screenshot({ path: "test-results/form-link-preview-390.png", fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await publish(page);

  const visitor = await visit(context, `${host}/visit`);
  await expect(visitor).toHaveTitle("How was your visit?");
  const meta = (key: string) =>
    visitor.locator(`meta[property="${key}"], meta[name="${key}"]`).first();
  await expect(meta("og:description")).toHaveAttribute("content", "Four short questions.");
  await expect(meta("og:image")).toHaveAttribute("content", /\/files\/[0-9a-f-]{36}$/);
  await expect(meta("twitter:card")).toHaveAttribute("content", "summary_large_image");
  await expect(visitor.locator('link[rel="icon"]').first()).toHaveAttribute("href", /\/files\//);
  await visitor.close();
});

// Settings › Hidden fields & variables (Phase 10): the link made from a typed value, and both
// kept with the response, on its page and in the CSV.
test("a value in the link and a score are kept with the response", async ({ page, context }) => {
  test.slow();
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await signIn(page);
  const { formUrl } = await newForm(page, "Quiz");
  await addQuestion(page, "Short text", "Capital of France?");
  await openTab(page, "Settings");
  await page.getByRole("button", { name: "Hidden fields & variables" }).click();

  // The headings explain themselves on hover.
  await page.getByRole("button", { name: "About Variables" }).hover();
  await expect(page.getByText("such as a quiz score")).toBeVisible();

  // No link to copy until a value is typed; the value stays through a rename.
  const hidden = page.getByRole("region", { name: "Hidden fields", exact: true });
  await hidden.getByRole("button", { name: "Add hidden field" }).click();
  await expect(hidden.getByRole("button", { name: /^Copy the link/ })).toHaveCount(0);
  await hidden.getByRole("textbox", { name: /^Value of/ }).fill("news letter");
  await hidden.getByRole("textbox", { name: "Hidden field name" }).fill("source");
  await page.keyboard.press("Enter");
  await expect(hidden).toContainText("/quiz?source=news%20letter");
  await hidden.getByRole("button", { name: "Copy the link for source" }).click();
  const link = await page.evaluate(() => navigator.clipboard.readText());

  const variables = page.getByRole("region", { name: "Variables", exact: true });
  await variables.getByRole("button", { name: "Add variable" }).click();
  await variables.getByRole("spinbutton", { name: "score1: starts at" }).fill("9");
  await expect(variables).toContainText("Not used yet");
  await saved(page);
  await page.screenshot({ path: "test-results/form-fields-1440.png" });
  await page.setViewportSize(PHONE);
  await page.screenshot({ path: "test-results/form-fields-390.png" });
  await page.setViewportSize({ width: 1440, height: 900 });

  // Straight to Logic, where answering adds 1.
  await variables.getByRole("button", { name: "Add a rule" }).click();
  const logic = page.getByRole("region", { name: "Logic for question 1" });
  await logic.getByRole("button", { name: "On answer: add calculation" }).click();
  await saved(page);
  await openTab(page, "Settings");
  await page.getByRole("button", { name: "Hidden fields & variables" }).click();
  await expect(variables).toContainText("Used in Question 1");
  await publish(page);

  const visitor = await visit(context, link);
  await visitor.getByLabel("Capital of France?").fill("Paris");
  await humanChecked(visitor);
  await visitor.getByRole("button", { name: "Submit" }).click();
  await expect(visitor.getByRole("heading", { name: "Thank you" })).toBeVisible();
  await visitor.close();

  await page.goto(`${formUrl}/responses`);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Export CSV" }).click(),
  ]);
  const [head = "", line = ""] = (await readFile(await download.path(), "utf8")).split("\r\n");
  expect(head.split(",").slice(2)).toEqual(["Capital of France?", "source", "score1"]);
  expect(line.split(",").slice(2)).toEqual(["Paris", "news letter", "10"]);

  await page
    .getByRole("link", { name: /Paris|UTC|2026/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: "Variables" })).toBeVisible();
  await expect(page.getByRole("definition").filter({ hasText: /^10$/ })).toBeVisible();
  await expect(page.getByRole("definition").filter({ hasText: "news letter" })).toBeVisible();
});
