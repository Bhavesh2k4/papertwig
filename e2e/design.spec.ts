import { expect, test } from "@playwright/test";

// Phase 1 slice 3: the theme reaches both apps, and /dev/ui never ships.
const apps = [
  // The app is on stone, like sign-in; customers' pages keep their own default (DESIGN.md).
  { name: "app", url: "http://localhost:4301/", paper: "rgb(247, 246, 244)" },
  { name: "pages", url: "http://localhost:4302/", paper: "rgb(252, 250, 243)" },
];

for (const app of apps) {
  test(`${app.name} uses the theme background and the self-hosted Inter font`, async ({ page }) => {
    const fontRequests: string[] = [];
    page.on("request", (req) => {
      if (req.resourceType() === "font") fontRequests.push(req.url());
    });
    await page.goto(app.url);
    const body = page.locator("body");
    await expect(body).toHaveCSS("background-color", app.paper);
    await expect(body).toHaveCSS("color", "rgb(11, 11, 12)");
    await expect(body).toHaveCSS("font-family", /^"Inter Variable"/);
    expect(await page.evaluate(() => document.fonts.check('16px "Inter Variable"'))).toBe(true);
    // Fonts come from our own origin, never a CDN.
    expect(fontRequests.length).toBeGreaterThan(0);
    for (const url of fontRequests) expect(new URL(url).origin).toBe(new URL(app.url).origin);
  });
}

test("app does not serve /dev/ui in a production build", async ({ page }) => {
  const res = await page.goto("http://localhost:4301/dev/ui");
  expect(res?.status()).toBe(404);
  await expect(page.getByText("UI kit")).toHaveCount(0);
});
