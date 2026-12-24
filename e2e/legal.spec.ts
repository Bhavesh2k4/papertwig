import { expect, type Page, test } from "@playwright/test";
import { PHONE } from "./form-helpers";
import { app } from "./sign-in-helpers";

// Phase 6 slice 3: pricing and the policy pages Dodo Payments reviews before live payments,
// linked from the footer of every public page and from under the sign-in card.

const PAGES = [
  { path: "/pricing", title: "Pricing" },
  { path: "/terms", title: "Terms of service" },
  { path: "/privacy", title: "Privacy policy" },
  { path: "/refunds", title: "Refund and cancellation policy" },
  { path: "/acceptable-use", title: "Acceptable use policy" },
  { path: "/subprocessors", title: "Subprocessors" },
];

const FOOTER = [
  { name: "Pricing", href: "/pricing" },
  { name: "Terms", href: "/terms" },
  { name: "Privacy", href: "/privacy" },
  { name: "Refunds", href: "/refunds" },
  { name: "Acceptable use", href: "/acceptable-use" },
  { name: "Subprocessors", href: "/subprocessors" },
  { name: "support@papertwig.com", href: "mailto:support@papertwig.com" },
];

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);
}

test("every public page has the policy footer, and every page in it opens", async ({
  page,
  request,
}) => {
  for (const path of ["/", ...PAGES.map((p) => p.path)]) {
    await page.goto(`${app}${path}`);
    const footer = page.getByRole("contentinfo");
    for (const link of FOOTER) {
      await expect(footer.getByRole("link", { name: link.name, exact: true })).toHaveAttribute(
        "href",
        link.href,
      );
    }
    await expect(footer).toContainText("Dodo Payments, our merchant of record");
  }
  for (const { path, title } of PAGES) {
    const res = await request.get(`${app}${path}`);
    expect(res.status(), path).toBe(200);
    await page.goto(`${app}${path}`);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page).toHaveTitle(`${title} · Papertwig`);
  }
});

test("the policies are dated, and the refund policy gives 7 days", async ({ page }) => {
  for (const { path } of PAGES.slice(1)) {
    await page.goto(`${app}${path}`);
    await expect(page.getByText(/^Last updated \d{1,2} \w+ \d{4}$/)).toBeVisible();
  }
  await page.goto(`${app}/refunds`);
  await expect(page.getByRole("main")).toContainText("within 7 days of paying");
});

test("pricing shows every plan's monthly and yearly price", async ({ page }) => {
  await page.goto(`${app}/pricing`);
  const card = (name: string) => page.getByRole("region", { name, exact: true });
  await expect(card("Free")).toContainText("$0");
  await expect(card("Starter").getByText("$12", { exact: true })).toBeVisible();
  await expect(card("Starter")).toContainText("or $120 a year ($10 a month, billed yearly)");
  await expect(card("Pro").getByText("$29", { exact: true })).toBeVisible();
  await expect(card("Pro")).toContainText("or $290 a year ($24.17 a month, billed yearly)");
  await expect(page.getByRole("link", { name: "Start free" })).toHaveAttribute("href", "/sign-in");
  await expect(card("Free").getByRole("term")).toHaveCount(9);

  // The rest of the limits, and who gets which email, are on their own page.
  await page.getByRole("link", { name: "See fair use" }).click();
  await expect(page).toHaveURL(`${app}/fair-use`);
  await expect(page).toHaveTitle("Fair use · Papertwig");
  const cells = (table: string, row: string) =>
    page.getByRole("table", { name: table }).getByRole("row", { name: row }).getByRole("cell");
  await expect(cells("Fair use limits on each plan", "Page and widget views")).toHaveText([
    "50,000",
    "250,000",
    "1,000,000",
  ]);
  await expect(cells("Emails sent on each plan", "an email on every response")).toHaveText([
    "No",
    "Yes",
    "Yes",
  ]);
  await page.screenshot({ path: "test-results/fair-use-1440.png", fullPage: true });
});

test("sign-in links the policies, and the pages fit a phone", async ({ page }) => {
  await page.goto(`${app}/sign-in`);
  // Each once, in the card's own sentence. Refunds is not on this page (owner, 2026-12-24).
  await expect(page.locator('a[href="/refunds"]')).toHaveCount(0);
  for (const path of ["/terms", "/privacy"]) {
    await expect(page.locator(`a[href="${path}"]`)).toHaveCount(1);
    await expect(page.locator(`a[href="${path}"]`)).toBeVisible();
  }
  await page.setViewportSize(PHONE);
  for (const path of ["/sign-in", "/", "/fair-use", ...PAGES.map((p) => p.path)]) {
    await page.goto(`${app}${path}`);
    await noSidewaysScroll(page);
  }
  for (const name of ["pricing", "fair-use"]) {
    await page.goto(`${app}/${name}`);
    await page.screenshot({ path: `test-results/${name}-390.png`, fullPage: true });
  }
  await page.goto(`${app}/subprocessors`);
  await page.screenshot({ path: "test-results/subprocessors-390.png", fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${app}/pricing`);
  await page.screenshot({ path: "test-results/pricing-1440.png", fullPage: true });
});
