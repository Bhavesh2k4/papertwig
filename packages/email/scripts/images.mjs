// Makes the email images in apps/app/public/email/ (3x, transparent): the wordmark in ink
// and in muted grey, from packages/ui/src/wordmark.ts, and the clock from the owner's design.
// Colours are theme.css's --foreground and --muted-foreground. Run again if the logo changes:
// pnpm --filter @papertwig/email images
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const out = path.join(root, "apps/app/public/email");
const require = createRequire(path.join(root, "package.json"));
const { chromium } = require("@playwright/test");
const { WORDMARK_GLYPHS, WORDMARK_LEAF, WORDMARK_VIEWBOX } = await import(
  path.join(root, "packages/ui/src/wordmark.ts")
);

const [, , vbW, vbH] = WORDMARK_VIEWBOX.split(" ").map(Number);
const variants = [
  { file: "logo.png", height: 26, fill: "#0b0b0c" }, // --foreground
  { file: "logo-muted.png", height: 16, fill: "#5c5a54" }, // --muted-foreground
];

const browser = await chromium.launch();
for (const v of variants) {
  const width = Math.round((v.height * vbW) / vbH);
  const paths = WORDMARK_GLYPHS.map(
    (g) => `<path d="${g.d}" transform="translate(${g.x} 0) scale(0.12 -0.12)"/>`,
  ).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${v.height}" viewBox="${WORDMARK_VIEWBOX}" fill="${v.fill}">${paths}<path d="${WORDMARK_LEAF}"/></svg>`;
  const page = await browser.newPage({
    viewport: { width, height: v.height },
    deviceScaleFactor: 3,
  });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
  await page.locator("svg").screenshot({ path: path.join(out, v.file), omitBackground: true });
  console.log(v.file, `${width}x${v.height}`);
  await page.close();
}
// The clock beside "Expires in" (owner's design, signin-email.html).
{
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 14 14" fill="none"><circle cx="7" cy="7" r="5.75" stroke="#5c5a54" stroke-width="1.4"/><path d="M7 4.2V7l1.9 1.3" stroke="#5c5a54" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const page = await browser.newPage({ viewport: { width: 14, height: 14 }, deviceScaleFactor: 3 });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
  await page.locator("svg").screenshot({ path: path.join(out, "clock.png"), omitBackground: true });
  console.log("clock.png 14x14");
  await page.close();
}
await browser.close();
