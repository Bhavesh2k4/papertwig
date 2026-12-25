import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { type Download, expect, type Page, test } from "@playwright/test";
import {
  PLAIN_QR,
  QR_CELLS,
  QR_CORNERS,
  QR_DOTS,
  QR_PRESETS,
  type QrStyle,
  renderQrSvg,
} from "../packages/core/src/qr-rules.ts";
import {
  addQuestion,
  FORMS,
  formIdOf,
  newForm,
  openNewProject,
  openNewWaitlist,
  openTab,
  PHONE,
  projectAddress,
  projectName,
  publish,
  query,
  signIn,
} from "./form-helpers";
import { app } from "./sign-in-helpers";

// Phase 5 slice 5: the Share tab's QR code, on Free, which has the designer too (owner,
// 2026-12-23): the plain code, its downloads, the designer and a saved design. Every design
// the designer can make is checked here to scan, drawn by the same core function.

const JSQR = createRequire(import.meta.url).resolve("jsqr/dist/jsQR.js");

/** A blank page that can decode QR codes (jsqr, loaded into the page). */
async function decoder(page: Page): Promise<(src: string) => Promise<string | null>> {
  const scanner = await page.context().newPage();
  await scanner.setContent("<!doctype html><title>scan</title>");
  await scanner.addScriptTag({ path: JSQR });
  return (src) =>
    scanner.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      type Scan = (d: Uint8ClampedArray, w: number, h: number) => { data: string } | null;
      return (window as unknown as { jsQR: Scan }).jsQR(data, width, height)?.data ?? null;
    }, src);
}

const svgSrc = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

async function downloaded(download: Download): Promise<Buffer> {
  const path = await download.path();
  return readFile(path);
}

const preview = (page: Page) => page.getByRole("img", { name: /^QR code for / });

/** The Share tab's QR code section. */
async function openQr(page: Page) {
  await page
    .getByRole("navigation", { name: "Share" })
    .getByRole("button", { name: "QR code" })
    .click();
}

/** A made-up round badge on a see-through background, in two colours. */
const badge = (page: Page) =>
  page.evaluate((size) => {
    const c = document.createElement("canvas");
    c.width = size * 4;
    c.height = size * 4;
    const x = c.getContext("2d");
    if (!x) throw new Error("no canvas");
    x.scale(size / 24, size / 24);
    x.fillStyle = "#1d5fd0";
    x.beginPath();
    x.arc(48, 48, 46, 0, 7);
    x.fill();
    x.fillStyle = "#ffb300";
    x.fillRect(30, 26, 36, 44);
    const small = document.createElement("canvas");
    small.width = size;
    small.height = size;
    const s = small.getContext("2d");
    if (!s) throw new Error("no canvas");
    s.drawImage(c, 0, 0, size, size);
    return { data: c.toDataURL("image/png"), cells: [...s.getImageData(0, 0, size, size).data] };
  }, QR_CELLS);

test("every design the designer offers scans, with and without a logo or caption", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const scan = await decoder(page);
  // A dark, busy logo: the worst case for the dots around it.
  const logo = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 96;
    const x = c.getContext("2d");
    if (!x) return "";
    x.fillStyle = "#111";
    x.fillRect(0, 0, 128, 96);
    x.fillStyle = "#f00";
    x.fillRect(20, 20, 40, 60);
    return c.toDataURL("image/png");
  });
  const url = "https://acme-studio.papertwig.link/early-access-waitlist-2027";
  const styles: QrStyle[] = [
    ...QR_PRESETS.map((p) => p.style),
    ...QR_DOTS.flatMap((dots) =>
      QR_CORNERS.map((corners) => ({
        ...PLAIN_QR,
        dots,
        corners,
        // The lowest contrast allowed: 7.0:1.
        dotColor: "#595959",
        cornerColor: "#595959",
        caption: "Scan me",
      })),
    ),
  ];
  const failed: string[] = [];
  for (const style of styles) {
    for (const withLogo of [false, true]) {
      for (const pixels of [300, 1024, 1200, 1800, 2048]) {
        const { svg } = renderQrSvg(url, style, { logo: withLogo ? logo : null, pixels });
        if ((await scan(svgSrc(svg))) !== url) {
          failed.push(`${style.dots}/${style.corners}/${style.dotColor}/${withLogo}/${pixels}`);
        }
      }
    }
  }
  expect(failed).toEqual([]);
});

test("a logo as the whole code scans, in every shape it offers", async ({ page }) => {
  const scan = await decoder(page);
  const { data, cells } = await badge(page);
  const url = "https://acme-studio.papertwig.link/early-access-waitlist-2027";
  const failed: string[] = [];
  for (const dots of ["square", "dots"] as const) {
    for (const corners of QR_CORNERS) {
      for (const pixels of [300, 1024, 2048]) {
        const style = { ...PLAIN_QR, dots, corners, logoFill: true, caption: "Scan me" };
        const { svg } = renderQrSvg(url, style, { logo: data, cells, pixels });
        if ((await scan(svgSrc(svg))) !== url) failed.push(`${dots}/${corners}/${pixels}`);
      }
    }
  }
  expect(failed).toEqual([]);
});

test("a published form's Share tab has a plain QR code to download as SVG and PNG", async ({
  page,
}) => {
  await signIn(page);
  const { host } = await newForm(page, "QR form");
  await addQuestion(page, "Email", "Your email");
  await openTab(page, "Share");
  await openQr(page);
  await expect(page.getByText("Publish the form to get a QR code for its link.")).toBeVisible();
  await expect(preview(page)).toHaveCount(0);

  await publish(page);
  const formUrl = `${host}/qr-form`;
  await expect(preview(page)).toHaveAttribute("alt", `QR code for ${formUrl}`);
  // The plain code, with the designer next to it.
  await expect(page.getByRole("button", { name: "Save design" })).toBeDisabled();
  await expect(page.getByLabel("Dot colour")).toBeVisible();
  await expect(page.getByRole("button", { name: "Back to plain" })).toHaveCount(0);

  const scan = await decoder(page);
  expect(await scan((await preview(page).getAttribute("src")) ?? "")).toBe(formUrl);

  const download = page.getByRole("button", { name: "Download", exact: true });
  await page.getByLabel("File", { exact: true }).selectOption("svg");
  const [svgFile] = await Promise.all([page.waitForEvent("download"), download.click()]);
  expect(svgFile.suggestedFilename()).toBe("qr-form-qr.svg");
  const svg = (await downloaded(svgFile)).toString("utf8");
  expect(svg).toContain('fill="#000000"');
  expect(await scan(svgSrc(svg))).toBe(formUrl);

  await page.getByLabel("File", { exact: true }).selectOption("png-2048");
  const [pngFile] = await Promise.all([page.waitForEvent("download"), download.click()]);
  expect(pngFile.suggestedFilename()).toBe("qr-form-qr.png");
  const png = await downloaded(pngFile);
  expect(png.subarray(1, 4).toString("ascii")).toBe("PNG");
  expect(png.readUInt32BE(16)).toBe(2048); // IHDR width
  expect(await scan(`data:image/png;base64,${png.toString("base64")}`)).toBe(formUrl);

  // By keyboard, with a visible focus ring.
  await page.getByLabel("File", { exact: true }).focus();
  await page.keyboard.press("Shift+Tab");
  await expect(download).toBeFocused();
  await expect(download).not.toHaveCSS("box-shadow", "none");

  for (const [name, size] of [
    ["phone", PHONE],
    ["desktop", { width: 1440, height: 900 }],
  ] as const) {
    await page.setViewportSize(size);
    await preview(page).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/qr-${name}.png`, fullPage: true });
  }
});

test("a saved design is drawn, and Back to plain undoes it", async ({ page }) => {
  await signIn(page);
  const { formUrl: builder } = await newForm(page, "Designed");
  await addQuestion(page, "Email", "Your email");
  await publish(page);
  const ink = QR_PRESETS.find((p) => p.name === "Ink")?.style;
  await query("update form set qr_style = $2::jsonb where id = $1", [
    formIdOf(builder),
    JSON.stringify(ink),
  ]);
  await page.goto(`${builder}?tab=share`);
  await openQr(page);
  const src = async () => decodeURIComponent((await preview(page).getAttribute("src")) ?? "");
  expect(await src()).toContain("#111679");
  await page.getByRole("button", { name: "Back to plain" }).click();
  await expect.poll(src).not.toContain("#111679");
  await expect
    .poll(() =>
      query<{ s: unknown }>("select qr_style as s from form where id = $1", [formIdOf(builder)]),
    )
    .toEqual([{ s: null }]);
});

test("a logo fills the whole code, in its own colour, and is saved that way", async ({ page }) => {
  await signIn(page);
  const { host, formUrl: builder } = await newForm(page, "Badge");
  await addQuestion(page, "Email", "Your email");
  await publish(page);
  await openTab(page, "Share");
  await openQr(page);
  const { data } = await badge(page);
  const buffer = Buffer.from(data.split(",")[1] ?? "", "base64");
  const picker = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Upload logo" }).click();
  await (await picker).setFiles({ name: "badge.png", mimeType: "image/png", buffer });
  const src = async () => decodeURIComponent((await preview(page).getAttribute("src")) ?? "");
  await expect.poll(src).toContain("<image ");
  await page.getByRole("button", { name: "Whole code" }).click();
  // The dots over a logo are square or round; the code takes the badge's blue.
  await expect(page.getByRole("button", { name: "Classy" })).toHaveCount(0);
  await expect(page.getByLabel("Dot colour")).not.toHaveValue("#000000");
  const scan = await decoder(page);
  expect(await scan((await preview(page).getAttribute("src")) ?? "")).toBe(`${host}/badge`);

  // The design stays while another section is open, and after saving and a reload.
  await page
    .getByRole("navigation", { name: "Share" })
    .getByRole("button", { name: "Link" })
    .click();
  await openQr(page);
  await page.getByRole("button", { name: "Save design" }).click();
  await expect(page.getByText("Design saved.")).toBeVisible();
  const [row] = await query<{ fill: boolean }>(
    "select (qr_style->>'logoFill')::boolean as fill from form where id = $1",
    [formIdOf(builder)],
  );
  expect(row?.fill).toBe(true);
  await page.reload();
  await openQr(page);
  await expect(page.getByRole("button", { name: "Whole code" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect.poll(src).toContain("<image ");
});

test("a waitlist's Share tab has its QR code too", async ({ page }) => {
  await signIn(page);
  const project = `e2e-${crypto.randomUUID().slice(0, 8)}`;
  await page.goto(`${app}/dashboard/projects`);
  await openNewProject(page);
  await projectName(page).fill("Site");
  await projectAddress(page).fill(project);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/projects/${project}`);
  const dialog = await openNewWaitlist(page, project);
  await dialog.getByLabel("Name", { exact: true }).fill("Launch list");
  await dialog.getByRole("button", { name: "Create waitlist" }).click();
  await expect(page).toHaveURL(new RegExp(`^${FORMS}/[0-9a-f-]{36}$`));
  await publish(page);
  await openTab(page, "Share");
  const formUrl = `http://${project}.localhost:4302/launch-list`;
  await expect(page.getByRole("link", { name: /^Open the form/ })).toHaveAttribute(
    "href",
    `${new URL(page.url()).pathname}/open`,
  );
  await openQr(page);
  const scan = await decoder(page);
  expect(await scan((await preview(page).getAttribute("src")) ?? "")).toBe(formUrl);
});
