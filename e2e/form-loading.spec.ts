import { expect, test } from "@playwright/test";
import {
  addQuestion,
  humanChecked,
  newForm,
  openTab,
  publish,
  signIn,
  subscribe,
  visit,
} from "./form-helpers";

// The form's loading screen (Phase 10): a sheet of paper that tears open once the form is ready,
// on every plan; on paid plans with the owner's own logo.

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

test("shows papertwig's name on Free, hosted and embedded, then leaves the form usable", async ({
  page,
  context,
  browser,
}) => {
  await signIn(page);
  const { host } = await newForm(page, "Hello");
  await addQuestion(page, "Short text", "Your name");
  await publish(page);
  const sheet = ".form-loading";
  expect(await (await page.request.get(`${host}/hello`)).text()).not.toContain('"form-loading"');

  await openTab(page, "Settings");
  await page.getByRole("switch", { name: "Loading screen" }).click();
  // Their own logo is for paid plans.
  await expect(page.getByRole("link", { name: "Upgrade for your own loading logo" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload", exact: true })).toBeDisabled();
  await publish(page);

  for (const path of ["/hello", "/embed/hello"]) {
    const visitor = await visit(context, `${host}${path}`);
    await expect(visitor.locator(sheet)).toHaveCount(0);
    await visitor.getByLabel("Your name").fill("Ada");
    if (path === "/hello") await humanChecked(visitor);
    await visitor.getByRole("button", { name: "Submit" }).click();
    await expect(visitor.getByText(/thank you/i).first()).toBeVisible();
  }

  // Without a script the styles alone lift it.
  const plain = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  await plain.goto(`${host}/hello`);
  await expect(plain.locator(sheet)).toBeVisible();
  await expect(plain.locator(sheet)).toContainText("pitcher forms");
  await expect(plain.locator(sheet)).toBeHidden({ timeout: 8000 });
});

test("shows the owner's own logo on a paid plan", async ({ page, browser }) => {
  await signIn(page);
  await subscribe(page);
  const { host } = await newForm(page, "Hello");
  await addQuestion(page, "Short text", "Your name");
  await openTab(page, "Settings");
  await page.getByRole("switch", { name: "Loading screen" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  await (await chooser).setFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByRole("button", { name: "Change", exact: true })).toBeVisible();
  await publish(page);

  const plain = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  await plain.goto(`${host}/hello`);
  const logo = plain.locator(".form-loading img");
  await expect(logo).toHaveAttribute("src", /^\/files\//);
  expect(await logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
  await expect(plain.locator(".form-loading")).not.toContainText("pitcher forms");
});
