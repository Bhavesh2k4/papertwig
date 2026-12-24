import { expect, type Page, test } from "@playwright/test";
import {
  addQuestion,
  FORMS,
  formIdOf,
  newForm,
  openNewForm,
  PHONE,
  publish,
  query,
  signIn,
} from "./form-helpers";
import { app } from "./sign-in-helpers";

// Phase 10: a project's Overview. Its responses and visits are put in with SQL: that a real
// submission is stored, and the hourly rollup of visits, have their own tests.

const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);

async function addVisits(formId: string, ago: number, views: number, starts: number, done: number) {
  await query(
    `insert into stats_daily (workspace_id, resource_type, resource_id, day, views, starts, completions, questions)
     select workspace_id, 'form', id, $2, $3, $4, $5, '{}' from form where id = $1`,
    [formId, day(ago), views, starts, done],
  );
}

/** `n` responses at noon UTC, `ago` days before today. */
async function addResponses(formId: string, ago: number, n: number, status = "accepted") {
  await query(
    `insert into submission (id, workspace_id, created_at, form_id, version_id, answers, hidden,
       status, counted, alerted_at)
     select gen_random_uuid(), f.workspace_id, $2::timestamptz + g * interval '1 second', f.id,
       f.published_version_id, '{}', '{}', $4, true, now()
     from form f, generate_series(1, $3::int) g where f.id = $1`,
    [formId, `${day(ago)}T12:00:00Z`, n, status],
  );
}

/** The button of one figure: its name, number, change and note. */
const figure = (page: Page, label: string) =>
  page.getByRole("region", { name: "Numbers" }).getByRole("button", { name: label });

test("the Overview starts with first steps, then shows what came in", async ({ page }) => {
  test.slow(); // two forms are built and published
  await signIn(page);
  const { host, formUrl } = await newForm(page, "Survey");
  const survey = formIdOf(formUrl);
  const overview = `${app}/dashboard/projects/${new URL(host).hostname.split(".")[0]}`;

  // Nobody has visited: the next step is the draft, then its link once it is live.
  await page.goto(overview);
  const steps = page.getByRole("region", { name: "First steps" });
  await expect(steps.getByRole("heading", { name: "Nobody has visited yet" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Numbers" })).toHaveCount(0);
  await expect(steps.getByRole("link", { name: "Open the draft" })).toHaveAttribute(
    "href",
    `/dashboard/forms/${survey}`,
  );
  await page.goto(formUrl);
  await addQuestion(page, "Short text", "Your name");
  await publish(page);
  await page.goto(overview);
  await expect(steps.getByRole("link", { name: "Get the link" })).toHaveAttribute(
    "href",
    `/dashboard/forms/${survey}?tab=share`,
  );
  await expect(steps.getByRole("listitem")).toHaveCount(3);
  await expect(steps.getByText("(done)")).toHaveCount(2);
  await expect(steps.locator('[aria-current="step"]')).toContainText("Wait for your first visitor");
  await page.screenshot({ path: "test-results/overview-steps-1440.png" });
  await page.setViewportSize(PHONE);
  await page.screenshot({ path: "test-results/overview-steps-390.png" });
  await page.setViewportSize({ width: 1440, height: 900 });

  // A second form, made the project's waitlist in the database.
  await page.goto(FORMS);
  await (await openNewForm(page)).getByLabel("Name", { exact: true }).fill("Launch list");
  await page.getByRole("button", { name: "Create form" }).click();
  await expect(page).toHaveURL(new RegExp(`^${FORMS}/[0-9a-f-]{36}$`));
  await addQuestion(page, "Short text", "Your name");
  await publish(page);
  const launch = formIdOf(page.url());
  await query("update form set kind = 'waitlist' where id = $1", [launch]);

  // Yesterday, the 30 days before, and further back than 30 days show. Spam never counts.
  await addVisits(survey, 1, 20, 10, 8);
  await addVisits(launch, 1, 10, 10, 6);
  await addResponses(survey, 1, 8);
  await addResponses(survey, 1, 5, "spam");
  await addResponses(launch, 1, 6);
  await addResponses(survey, 40, 7);

  await page.goto(overview, { waitUntil: "networkidle" });
  await expect(steps).toHaveCount(0);
  const period = page.getByRole("navigation", { name: "Period" });
  await expect(period.locator('[aria-current="page"]')).toHaveText("30 days");
  await expect(figure(page, "Visits")).toContainText("30");
  await expect(figure(page, "Responses")).toContainText("14");
  await expect(figure(page, "Responses")).toContainText("100% more than the period before");
  await expect(figure(page, "Responses")).toContainText("8 forms · 6 waitlist");
  await expect(figure(page, "Completion rate")).toContainText("70%");
  await expect(figure(page, "Testimonials")).toContainText("none to approve");

  // The chart: both lines, then the waitlist alone, then both again. The arrow keys read a day.
  // The grey line is the shown line's own past, so two lines have none.
  await expect(page.getByText(/days earlier$/)).toHaveCount(0);
  const chart = page.getByRole("slider");
  await expect(chart).toHaveAccessibleName("Responses per day");
  await chart.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(chart).toHaveAttribute("aria-valuetext", /: Responses 14, 30 days earlier 0$/);
  const alone = page.getByRole("button", { name: "Waitlist", exact: true });
  await alone.click();
  await expect(alone).toHaveAttribute("aria-pressed", "true");
  await expect(chart).toHaveAccessibleName("Waitlist per day");
  await expect(page.getByText("Waitlist, 30 days earlier")).toBeVisible();
  await chart.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(chart).toHaveAttribute("aria-valuetext", /: Waitlist 6, 30 days earlier 0$/);
  await alone.click();
  await expect(chart).toHaveAccessibleName("Responses per day");

  // Another figure opens its own chart.
  await figure(page, "Completion rate").click();
  await expect(figure(page, "Completion rate")).toHaveAttribute("aria-pressed", "true");
  await expect(chart).toHaveAccessibleName("Completion rate per day");
  await expect(alone).toHaveCount(0);

  // The forms, busiest first, and the newest things sent.
  const rows = page.getByRole("region", { name: "Forms" }).getByRole("row");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(1)).toContainText("Survey");
  await expect(rows.nth(1)).toContainText("80%");
  await expect(rows.nth(2)).toContainText("Launch list");
  await expect(page.getByRole("region", { name: "Waiting for you" })).toContainText("Nothing.");
  await expect(page.getByRole("region", { name: "Latest" }).getByRole("listitem")).toHaveCount(6);

  // 90 days reach the older responses; the choice is in the address.
  await period.getByRole("link", { name: "90 days" }).click();
  await expect(page).toHaveURL(`${overview}?days=90`);
  await expect(figure(page, "Responses")).toContainText("21");

  // On a phone nothing runs off the side.
  await page.setViewportSize(PHONE);
  await expect(figure(page, "Responses")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});
