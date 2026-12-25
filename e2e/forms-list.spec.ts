import { expect, test } from "@playwright/test";
import {
  addQuestion,
  addResponses,
  addVisits,
  formIdOf,
  newForm,
  PHONE,
  publish,
  signIn,
} from "./form-helpers";
import { app } from "./sign-in-helpers";

// Phase 10: a project's Forms list. Responses and visits are put in with SQL.

test("a draft asks to be finished; a live form shows its last 30 days", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: app });
  await signIn(page);
  const { host, formUrl } = await newForm(page, "Survey");
  const id = formIdOf(formUrl);
  const list = `${app}/dashboard/projects/${new URL(host).hostname.split(".")[0]}/forms`;
  const row = page.getByRole("table", { name: "Forms" }).locator("tbody tr");

  await page.goto(list);
  await expect(row).toContainText("Draft · 0 questions");
  await row.getByRole("link", { name: "Finish and publish Survey" }).click();
  await expect(page).toHaveURL(formUrl);
  await addQuestion(page, "Short text", "Your name");
  await publish(page);

  await addResponses(id, 2, 3);
  await addResponses(id, 40, 2);
  await addResponses(id, 2, 5, "spam");
  await addVisits(id, 2, 10, 4, 3);
  await addVisits(id, 40, 10, 4, 1);
  await page.goto(list, { waitUntil: "networkidle" });
  await expect(row).toContainText("3 responses in 30 days");
  await expect(row).toContainText("50% more than the period before");
  await expect(row).toContainText("75% finished it");
  // The responses are from noon UTC, so before noon today they are not two full days old yet.
  await expect(row).toContainText(/Yesterday|2 days ago/);

  await row.hover();
  const open = row.getByRole("link", { name: "Open Survey in a new tab" });
  await expect(open).toHaveAttribute("href", /localhost:4302\/survey$/);
  await row.getByRole("button", { name: "Copy link to Survey" }).click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(await open.getAttribute("href"));

  // The count opens the responses; anywhere else on the row opens the form.
  await row.getByRole("link", { name: /3 responses in 30 days/ }).click();
  await expect(page).toHaveURL(`${formUrl}/responses`);
  await page.goto(list);
  await row.click({ position: { x: 500, y: 10 } });
  await expect(page).toHaveURL(formUrl);

  // The filters along the top, and a phone.
  await page.goto(list);
  const filter = page.getByRole("navigation", { name: "Filter by status" });
  await filter.getByRole("link", { name: "Drafts 0" }).click();
  await expect(page.getByText("No forms match.")).toBeVisible();
  await filter.getByRole("link", { name: "Live 1" }).click();
  await expect(row).toHaveCount(1);
  await page.getByRole("searchbox", { name: "Find a form" }).fill("nothing");
  await page.keyboard.press("Enter");
  await expect(page.getByText("No forms match.")).toBeVisible();
  await page.setViewportSize(PHONE);
  await page.goto(list);
  await expect(row).toContainText("in 30 days");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    PHONE.width,
  );
});
