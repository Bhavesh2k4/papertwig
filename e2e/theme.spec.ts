import { expect, type Locator, type Page, test } from "@playwright/test";
import { contrastRatio } from "../packages/core/src/contrast.ts";
import { THEME_PRESETS } from "../packages/core/src/form-look.ts";
import { FORM_FONT_KEYS } from "../packages/core/src/form-theme.ts";
import {
  addQuestion,
  newForm,
  openTab,
  PHONE,
  publish,
  saved,
  signIn,
  subscribe,
} from "./form-helpers";
import { uniqueIp } from "./sign-in-helpers";

// Phase 5 slice 6: a form's theme and font on every plan, and its logo on paid ones. Set in the
// Build tab's Design panel, shown in the preview at once and on the live page and its embed from
// the next publish. Only the chosen font's files load. Every colour pair is checked in core
// (form-theme.test.ts); here the live page's computed colours are checked as drawn.

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const midnight = THEME_PRESETS.find((p) => p.key === "midnight")?.look;
if (!midnight) throw new Error("no Midnight preset");

/** "rgb(21, 22, 27)" as "#15161b"; transparent and the like as null. */
function hex(css: string): string | null {
  const m = css.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
  if (!m) return null;
  return `#${m
    .slice(1, 4)
    .map((v) => Number(v).toString(16).padStart(2, "0"))
    .join("")}`;
}

async function colours(el: Locator): Promise<{ color: string; background: string | null }> {
  const s = await el.evaluate((e) => {
    const c = getComputedStyle(e);
    return { color: c.color, background: c.backgroundColor };
  });
  const color = hex(s.color);
  if (!color) throw new Error(`no text colour: ${s.color}`);
  return { color, background: hex(s.background) };
}

/** Text in `el` against the background `on` (or its own), at least 4.5:1. */
async function readable(el: Locator, on?: string): Promise<void> {
  const { color, background } = await colours(el);
  const bg = on ?? background;
  if (!bg) throw new Error("no background");
  expect(contrastRatio(color, bg), `${color} on ${bg}`).toBeGreaterThanOrEqual(4.5);
}

/** A visitor's page that records which font files load, from its own address. */
async function visitRecording(page: Page, url: string): Promise<{ v: Page; fonts: string[] }> {
  const v = await page.context().newPage();
  const fonts: string[] = [];
  v.on("request", (r) => {
    if (/\.woff2?(\?|$)/.test(r.url())) fonts.push(r.url());
  });
  const ip = uniqueIp();
  await v.route(`${new URL(url).origin}/**`, (route) =>
    route.continue({ headers: { ...route.request().headers(), "cf-connecting-ip": ip } }),
  );
  await v.goto(url);
  return { v, fonts };
}

const design = (page: Page) => page.getByRole("region", { name: "Settings" });

/** Opens one part of the Design panel, from its list or from another part. */
async function openPart(page: Page, name: string): Promise<void> {
  const back = page.getByRole("button", { name: /^Back to Design from/ });
  if (await back.isVisible()) await back.click();
  await page.getByRole("button", { name: new RegExp(`^${name}\\b`) }).click();
  await expect(back).toBeVisible();
}

async function uploadLogo(page: Page): Promise<void> {
  await openPart(page, "Layout");
  const chooser = page.waitForEvent("filechooser");
  await design(page).getByRole("button", { name: "Upload" }).click();
  await (await chooser).setFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG });
  await expect(design(page).getByRole("button", { name: "Change" })).toBeVisible();
}

test("the owner themes a form; the live page and its embed show it once published", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signIn(page);
  await subscribe(page);
  const { host } = await newForm(page, "Themed");
  await addQuestion(page, "Email", "Your email");
  await addQuestion(page, "Dropdown", "Pick one");
  await publish(page);

  // Published with the default look: the white card, Inter.
  const { v: before } = await visitRecording(page, `${host}/themed`);
  await expect(before.locator("form[data-ready]")).toBeVisible();
  expect((await colours(before.locator("main"))).background).toBe("#ffffff");
  await before.close();

  // Design: a preset by keyboard (arrow keys move through the radios), a font, a button
  // colour typed as text, and a logo.
  await design(page).getByRole("tab", { name: "Design" }).click();
  await openPart(page, "Theme");
  const presets = design(page).getByRole("group", { name: "Theme" });
  await expect(presets.getByRole("radio", { name: "Default" })).toBeChecked();
  await presets.getByRole("radio", { name: "Default" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(presets.getByRole("radio", { name: "Midnight" })).toBeChecked();
  await expect(presets.getByRole("radio", { name: "Midnight" })).toBeFocused();
  // Its tile shows a visible focus ring.
  const tile = presets.locator("label", { hasText: "Midnight" }).locator("span").first();
  expect(await tile.evaluate((e) => getComputedStyle(e).outlineStyle)).not.toBe("none");

  await openPart(page, "Text");
  await design(page).getByRole("combobox", { name: "Font", exact: true }).selectOption("fraunces");
  await openPart(page, "Buttons");
  const buttons = design(page).getByRole("textbox", { name: "Button colour", exact: true });
  await buttons.fill("zz");
  await expect(design(page).getByText("Enter a colour code")).toBeVisible();
  await expect(buttons).toHaveAttribute("aria-invalid", "true");
  await buttons.fill("#FFB86B");
  await expect(design(page).getByText("Enter a colour code")).toHaveCount(0);
  await uploadLogo(page);
  await saved(page);
  // Picking a preset and then a colour leaves no preset chosen.
  await openPart(page, "Theme");
  await expect(presets.getByRole("radio", { checked: true })).toHaveCount(0);

  // The preview shows it now.
  const preview = page.getByRole("region", { name: "Preview" });
  const previewForm = preview.locator("form");
  expect((await colours(previewForm)).background).toBe(midnight.background);
  expect(await previewForm.evaluate((e) => getComputedStyle(e).fontFamily)).toMatch(/^"?Fraunces/);
  await expect(preview.getByTestId("form-logo")).toBeVisible();

  // The live page keeps the published look until the next publish.
  const { v: still } = await visitRecording(page, `${host}/themed`);
  await expect(still.locator("form[data-ready]")).toBeVisible();
  expect((await colours(still.locator("main"))).background).toBe("#ffffff");
  await expect(still.getByTestId("form-logo")).toHaveCount(0);
  await still.close();

  await publish(page);
  const { v, fonts } = await visitRecording(page, `${host}/themed`);
  await expect(v.locator("form[data-ready]")).toBeVisible();
  const main = v.locator("main");
  const bg = midnight.background;
  expect((await colours(main)).background).toBe(bg);
  expect(await main.evaluate((e) => getComputedStyle(e).fontFamily)).toMatch(/^"?Fraunces/);
  const logo = v.getByTestId("form-logo");
  await expect(logo).toBeVisible();
  expect(await logo.getAttribute("src")).toMatch(/^\/files\/[0-9a-f-]{36}$/);
  await expect.poll(() => logo.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1);

  // Text as drawn: the title, the badge, the button (in its chosen colour). One question
  // a page: the email first, with OK.
  await readable(v.getByText("Your email").first(), bg);
  await readable(v.getByText("Made with"), bg);
  const ok = v.getByRole("button", { name: "OK" });
  expect((await colours(ok)).background).toBe("#ffb86b");
  await readable(ok);

  // An error message stays readable on the dark background.
  await v.getByLabel("Your email").fill("not an email");
  await ok.click();
  const alert = v.getByText("Enter a valid email address.");
  await expect(alert).toBeVisible();
  await readable(alert, bg);
  // The focus ring shows on the dark background, reached by keyboard.
  await v.getByLabel("Your email").focus();
  await v.keyboard.press("Tab");
  await expect(ok).toBeFocused();
  expect(await ok.evaluate((e) => getComputedStyle(e).boxShadow)).not.toBe("none");

  // The dropdown's list opens in a portal outside the page's main, themed all the same.
  await v.getByLabel("Your email").fill("ada@example.com");
  await ok.click();
  await v.getByRole("combobox").click();
  const list = v.getByRole("listbox");
  await expect(list).toBeVisible();
  const popup = v.locator('[data-slot="select-content"]');
  expect((await colours(popup)).background).toBe(bg);
  await readable(list.getByRole("option").first(), bg);
  expect(await popup.evaluate((e) => getComputedStyle(e).fontFamily)).toMatch(/^"?Fraunces/);
  await v.keyboard.press("Escape");
  await readable(v.getByRole("button", { name: "Submit" }));

  // Only the chosen font's files load: none of the other choices.
  await expect.poll(() => fonts.some((f) => /fraunces/i.test(f))).toBe(true);
  for (const key of FORM_FONT_KEYS.filter((k) => k !== "fraunces" && k !== "inter")) {
    expect(fonts.filter((f) => f.toLowerCase().includes(key))).toEqual([]);
  }

  for (const [name, size] of [
    ["phone", PHONE],
    ["desktop", { width: 1440, height: 900 }],
  ] as const) {
    await v.setViewportSize(size);
    await expect(logo).toBeVisible();
    const box = await logo.boundingBox();
    expect(box?.height).toBeGreaterThan(0);
    // No sideways scroll.
    expect(await v.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await v.screenshot({ path: `test-results/theme-${name}.png`, fullPage: true });
  }

  // The embedded form has the same look.
  const { v: embed } = await visitRecording(page, `${host}/embed/themed`);
  await expect(embed.locator("form[data-ready]")).toBeVisible();
  expect((await colours(embed.locator("main"))).background).toBe(bg);
  await expect(embed.getByTestId("form-logo")).toBeVisible();
});

test("a closed form's message keeps the theme and logo; back to default restores the look", async ({
  page,
}) => {
  await signIn(page);
  await subscribe(page);
  const { host } = await newForm(page, "Closed theme");
  await addQuestion(page, "Email", "Your email");
  await design(page).getByRole("tab", { name: "Design" }).click();
  await openPart(page, "Theme");
  await design(page)
    .getByRole("group", { name: "Theme" })
    .getByRole("radio", { name: "Forest" })
    .check();
  await uploadLogo(page);
  await saved(page);
  // The Design panel at 1440px, then on a phone (the editing sheet, from Edit).
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: "test-results/theme-builder-desktop.png" });
  await page.setViewportSize(PHONE);
  await page.getByRole("button", { name: /^Edit/ }).click();
  await page.getByRole("tab", { name: "Design" }).click();
  await openPart(page, "Theme");
  await expect(page.getByRole("radio", { name: "Forest" })).toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/theme-builder-phone.png" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await openTab(page, "Settings");
  await page
    .getByRole("navigation", { name: "Settings" })
    .getByRole("button", { name: "Access" })
    .click();
  await page.getByRole("switch", { name: "Accept responses" }).click();
  await saved(page);
  await publish(page);

  const forest = THEME_PRESETS.find((p) => p.key === "forest")?.look;
  const { v } = await visitRecording(page, `${host}/closed-theme`);
  const status = v.getByRole("status").filter({ hasText: "no longer taking responses" });
  await expect(status).toBeVisible();
  expect((await colours(v.locator("main"))).background).toBe(forest?.background);
  await readable(status, forest?.background);
  await expect(v.getByTestId("form-logo")).toBeVisible();
  await v.close();

  // Back to default keeps the logo and drops the colours and font.
  await openTab(page, "Build");
  await design(page).getByRole("tab", { name: "Design" }).click();
  await openPart(page, "Theme");
  await design(page)
    .getByRole("group", { name: "Theme" })
    .getByRole("radio", { name: "Default" })
    .check();
  await saved(page);
  await publish(page);
  const { v: after } = await visitRecording(page, `${host}/closed-theme`);
  await expect(after.getByRole("status")).toBeVisible();
  expect((await colours(after.locator("main"))).background).toBe("#ffffff");
  await expect(after.getByTestId("form-logo")).toBeVisible();
});
