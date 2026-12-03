import { expect, test } from "@playwright/test";

const apps = [
  { name: "app", url: "http://localhost:4301/", heading: "Papertwig" },
  { name: "pages", url: "http://localhost:4302/", heading: "Papertwig pages" },
];

for (const app of apps) {
  test(`${app.name} serves its home page`, async ({ page }) => {
    const res = await page.goto(app.url);
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(app.heading);
  });

  test(`${app.name} returns 404 for an unknown path`, async ({ page }) => {
    const res = await page.goto(`${app.url}does-not-exist`);
    expect(res?.status()).toBe(404);
  });
}
