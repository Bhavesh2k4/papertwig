import { expect, test } from "@playwright/test";
import { formIdOf, newForm, PHONE, query, signIn } from "./form-helpers";
import { app } from "./sign-in-helpers";

// Phase 6 slice 4b: a month's page views are the sum of the form's daily rows (written here
// as the hourly rollup would), shown on the Plan page; past 80% and 100% of the plan's a
// banner says so on every dashboard page, and pages keep working.

const setViews = (formId: string, views: number) =>
  query(
    `insert into stats_daily (workspace_id, resource_type, resource_id, day, views)
     select workspace_id, 'form', id, (now() at time zone 'utc')::date, $2 from form where id = $1
     on conflict on constraint stats_daily_resource_day do update set views = excluded.views`,
    [formId, views],
  );

test("views: the Plan page's meter, and a banner from 80% of the plan's", async ({ page }) => {
  await signIn(page);
  const { formUrl } = await newForm(page, "Contact");
  const formId = formIdOf(formUrl);
  const banner = page.getByRole("status").filter({ hasText: "page views" });

  await setViews(formId, 1_200);
  await page.goto(`${app}/dashboard/settings/plan`);
  const main = page.getByRole("main");
  await expect(main.getByText("1,200 / 50,000", { exact: true })).toBeVisible();
  await expect(main.getByRole("progressbar", { name: "Page views this month" })).toBeVisible();
  await expect(banner).toHaveCount(0);

  await setViews(formId, 41_000);
  await page.goto(`${app}/dashboard/projects`);
  await expect(banner).toContainText(
    "You’ve used 82% of this month’s page views (41,000 of 50,000). Pages keep working past the limit.",
  );
  await banner.getByRole("link", { name: "See plans" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/settings/plan`);
  await expect(main.getByText("41,000 / 50,000", { exact: true })).toBeVisible();

  await setViews(formId, 50_000);
  await page.reload();
  await expect(banner).toContainText(
    "You’re past this month’s page views (50,000 of 50,000). Your pages keep working; nothing is blocked.",
  );
  await page.setViewportSize(PHONE);
  await page.screenshot({ path: "test-results/views-banner-390.png" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: "test-results/views-banner-1440.png" });
});
