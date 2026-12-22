import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import {
  humanChecked,
  openNewProject,
  PHONE,
  projectAddress,
  projectName,
  query,
  signIn,
} from "./form-helpers";
import { app, uniqueIp } from "./sign-in-helpers";

// Phase 8 slice 1: Dandelion Testimonials' collection form. The owner turns it on; a
// visitor on a phone leaves a rating, words, name, role and a photo, and must agree to it
// being published (Turnstile's always-pass test keys, as for forms). It waits for approval;
// the owner sees it in the dashboard, its photo served from the pages host by a short-lived
// link and stripped of its location. An SVG passed off as a PNG is refused.

// A real 8x8 JPEG with a GPS position and an author in its EXIF (made with exiftool).
const JPEG = Buffer.from(
  "/9j/4QC0RXhpZgAATU0AKgAAAAgAAwE7AAIAAAAIAAAAMgITAAMAAAABAAEAAIglAAQAAAABAAAAOgAAAABTb21lb25lAAAFAAAAAQAAAAQCAwAAAAEAAgAAAAJOAAAAAAIABQAAAAMAAAB8AAMAAgAAAAJXAAAAAAQABQAAAAMAAACUAAAAAAAAADMAAAABAAAAHgAAAAEAAAAAAAAAAQAAAAAAAAABAAAABwAAAAEAAAAMAAAAAf/AABEIAAgACAMBIgACEQEDEQH/xAAfAAABBQEBAQEBAQAAAAAAAAAAAQIDBAUGBwgJCgv/xAC1EAACAQMDAgQDBQUEBAAAAX0BAgMABBEFEiExQQYTUWEHInEUMoGRoQgjQrHBFVLR8CQzYnKCCQoWFxgZGiUmJygpKjQ1Njc4OTpDREVGR0hJSlNUVVZXWFlaY2RlZmdoaWpzdHV2d3h5eoOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4eLj5OXm5+jp6vHy8/T19vf4+fr/xAAfAQADAQEBAQEBAQEBAAAAAAAAAQIDBAUGBwgJCgv/xAC1EQACAQIEBAMEBwUEBAABAncAAQIDEQQFITEGEkFRB2FxEyIygQgUQpGhscEJIzNS8BVictEKFiQ04SXxFxgZGiYnKCkqNTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqCg4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2dri4+Tl5ufo6ery8/T19vf4+fr/2wBDAAkJCQkJCRAJCRAWEBAQFh4WFhYWHiYeHh4eHiYuJiYmJiYmLi4uLi4uLi43Nzc3NzdAQEBAQEhISEhISEhISEj/2wBDAQsMDBIREh8RER9LMyozS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0v/3QAEAAH/2gAMAwEAAhEDEQA/ANpV1Ejzp7mPehyyAfLgccEnr70/7bJ/f/8AQaZL/wAtfoayK9t1H/SOCFOMlqj/2Q==",
  "base64",
);
const SVG = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>");

async function newProject(page: Page): Promise<string> {
  const slug = `e2e-${crypto.randomUUID().slice(0, 8)}`;
  await page.goto(`${app}/dashboard/projects`);
  await openNewProject(page);
  await projectName(page).fill("Acme");
  await projectAddress(page).fill(slug);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/projects/${slug}`);
  return slug;
}

/** The collection form as a visitor on a phone sees it, once hydrated. */
async function visit(context: BrowserContext, url: string): Promise<Page> {
  const visitor = await context.newPage();
  const ip = uniqueIp();
  await visitor.route(`${new URL(url).origin}/**`, (route) =>
    route.continue({ headers: { ...route.request().headers(), "cf-connecting-ip": ip } }),
  );
  await visitor.setViewportSize(PHONE);
  await visitor.goto(url, { waitUntil: "networkidle" });
  return visitor;
}

async function turnOn(page: Page, slug: string): Promise<string> {
  await page.goto(`${app}/dashboard/projects/${slug}/testimonials`, { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "No testimonials yet" })).toBeVisible();
  await page.getByRole("button", { name: "Turn on collection form" }).click();
  await expect(page.getByText("On: anyone with the link can leave a testimonial.")).toBeVisible();
  return `http://${slug}.localhost:4302/testimonial`;
}

const stored = (slug: string) =>
  query<{
    status: string;
    rating: number;
    author_role: string | null;
    avatar_type: string | null;
    consent: boolean;
  }>(
    "select t.status, t.rating, t.author_role, t.avatar_type, t.consent_at is not null as consent from testimonial t join project p on p.id = t.project_id where p.slug = $1",
    [slug],
  );

test("a visitor leaves a testimonial with a photo; it waits for the owner, its location removed", async ({
  page,
  context,
}) => {
  test.slow();
  expect(JPEG.includes("Someone")).toBe(true);
  await signIn(page);
  const slug = await newProject(page);
  const url = `http://${slug}.localhost:4302/testimonial`;

  // Until the owner turns it on, the page is not found.
  const before = await context.newPage();
  expect((await before.goto(url))?.status()).toBe(404);
  await before.close();
  await turnOn(page, slug);

  const visitor = await visit(context, url);
  await expect(visitor.getByRole("heading", { name: "Leave a testimonial" })).toBeVisible();
  const form = visitor.getByTestId("testimonial-form");
  await form.getByLabel("4 of 5 stars").check();
  await form.getByLabel("Your testimonial").fill("Set up our waitlist in ten minutes.");
  await form.getByLabel("Your name").fill("Ada Lovelace");
  await form.getByLabel(/^Role or company/).fill("Founder, Engines");
  await form
    .getByLabel(/^Your photo/)
    .setInputFiles({ name: "me.jpg", mimeType: "image/jpeg", buffer: JPEG });

  // Without the consent box ticked nothing is sent.
  await form.getByRole("button", { name: "Send testimonial" }).click();
  await expect(
    form.getByText("Tick the box to agree to your testimonial being published."),
  ).toBeVisible();
  expect(await stored(slug)).toEqual([]);

  await humanChecked(visitor);
  await form.getByLabel(/^I agree to Acme publishing/).check();
  await form.getByRole("button", { name: "Send testimonial" }).click();
  await expect(visitor.getByText("Thank you! Your testimonial is in.")).toBeVisible();
  const width = await visitor.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(PHONE.width);
  expect(await stored(slug)).toEqual([
    {
      status: "pending",
      rating: 4,
      author_role: "Founder, Engines",
      avatar_type: "image/jpeg",
      consent: true,
    },
  ]);

  // The owner sees it waiting, with the photo drawn from the pages host.
  await page.reload({ waitUntil: "networkidle" });
  const list = page.getByTestId("owner-testimonials");
  await expect(list.getByText("Ada Lovelace")).toBeVisible();
  await expect(list.getByText("Founder, Engines")).toBeVisible();
  await expect(list.getByRole("img", { name: "4 of 5 stars" })).toBeVisible();
  await expect(list.getByText("Waiting for approval")).toBeVisible();
  const photo = list.locator("img");
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(8);

  // Opened through the dashboard: a JPEG from the pages host, without the EXIF it came with.
  const [row] = await query<{ id: string }>(
    "select t.id from testimonial t join project p on p.id = t.project_id where p.slug = $1",
    [slug],
  );
  const res = await page.request.get(`${app}/dashboard/avatars/${row?.id}`);
  expect(res.status()).toBe(200);
  expect(new URL(res.url()).host).toBe(`${slug}.localhost:4302`);
  expect(res.headers()["content-type"]).toBe("image/jpeg");
  expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  const body = await res.body();
  expect(body.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
  expect(body.includes("Exif")).toBe(false);
  expect(body.includes("Someone")).toBe(false);
  expect(body.length).toBeLessThan(JPEG.length);

  // Straight to the pages host, without the signed link, it is refused.
  const direct = await context.request.get(`http://${slug}.localhost:4302/files/avatar/${row?.id}`);
  expect(direct.status()).toBe(403);
});

test("an SVG named .png is refused, and a closed form is not found", async ({ page, context }) => {
  await signIn(page);
  const slug = await newProject(page);
  const url = await turnOn(page, slug);

  const visitor = await visit(context, url);
  const form = visitor.getByTestId("testimonial-form");
  await form.getByLabel("5 of 5 stars").check();
  await form.getByLabel("Your testimonial").fill("Great");
  await form.getByLabel("Your name").fill("Mallory");
  await form
    .getByLabel(/^Your photo/)
    .setInputFiles({ name: "me.png", mimeType: "image/png", buffer: SVG });
  await form.getByLabel(/^I agree to Acme publishing/).check();
  await humanChecked(visitor);
  await form.getByRole("button", { name: "Send testimonial" }).click();
  await expect(form.getByText("Your photo must be a PNG, JPEG or WebP image.")).toBeVisible();
  expect(await stored(slug)).toEqual([]);

  // Turned off with nothing received, the page is gone and the dashboard is empty again.
  await page.getByRole("button", { name: "Turn off" }).click();
  await expect(page.getByRole("heading", { name: "No testimonials yet" })).toBeVisible();
  expect((await visitor.goto(url))?.status()).toBe(404);
});
