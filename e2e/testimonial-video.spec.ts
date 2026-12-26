import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import {
  closeAdd,
  humanChecked,
  openAdd,
  openNewProject,
  PHONE,
  projectAddress,
  projectName,
  query,
  signIn,
} from "./form-helpers";
import { app, uniqueIp } from "./sign-in-helpers";

// Phase 8 slice 8: a testimonial's optional YouTube or Loom video. A visitor gives a link on
// the collection form (another site's is refused); the owner sees it in the queue and
// approves it; a wall shows a panel and asks nothing of YouTube until the visitor presses
// play, then frames the privacy-enhanced player. The owner adds one with a Loom link by hand.
// YouTube and Loom are blocked here, so the test sees what is asked of them, never their
// answer.

const YT = "dQw4w9WgXcQ";
const LOOM = "e5b8c04bca094dd8a5507925ab887002";
const VIDEO_HOSTS =
  /^https:\/\/([a-z0-9-]+\.)*(youtube|youtube-nocookie|youtu|ytimg|googlevideo|loom)\.(com|be)\//;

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

/** A visitor's page from its own address, with every request to YouTube or Loom blocked. */
async function visit(context: BrowserContext, url: string, asked: string[]): Promise<Page> {
  const visitor = await context.newPage();
  const ip = uniqueIp();
  await visitor.route(`${new URL(url).origin}/**`, (route) =>
    route.continue({ headers: { ...route.request().headers(), "cf-connecting-ip": ip } }),
  );
  await visitor.route(VIDEO_HOSTS, (route) => {
    asked.push(route.request().url());
    return route.abort();
  });
  await visitor.setViewportSize(PHONE);
  await visitor.goto(url, { waitUntil: "networkidle" });
  return visitor;
}

const videos = (slug: string) =>
  query<{ video_provider: string | null; video_id: string | null }>(
    `select t.video_provider, t.video_id from testimonial t
       join project p on p.id = t.project_id where p.slug = $1`,
    [slug],
  );

test("a visitor's YouTube video waits for approval, then plays on a wall only when pressed", async ({
  page,
  context,
}) => {
  await signIn(page);
  const slug = await newProject(page);
  const testimonials = `${app}/dashboard/projects/${slug}/testimonials`;
  await page.goto(testimonials, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Turn on collection form" }).click();
  await expect(page.getByText("Send your customers this link.", { exact: false })).toBeVisible();

  const asked: string[] = [];
  const visitor = await visit(context, `http://${slug}.localhost:4302/testimonial`, asked);
  const form = visitor.getByTestId("testimonial-form");
  await form.getByLabel("5 of 5 stars").check();
  await form.getByLabel("Your testimonial").fill("Set up our waitlist in ten minutes.");
  await form.getByLabel("Your name").fill("Ada Lovelace");
  await form.getByLabel(/^I agree to Acme publishing/).check();

  // Another site's video is refused, by the server, beside the field.
  await form.getByLabel(/^Video link/).fill("https://vimeo.com/76979871");
  await humanChecked(visitor);
  await form.getByRole("button", { name: "Send testimonial" }).click();
  await expect(
    form.getByText("Paste a YouTube or Loom link to your video, or leave it empty."),
  ).toBeVisible();
  expect(await videos(slug)).toEqual([]);

  // A short link with tracking and a start time is kept as YouTube and the id alone.
  await form.getByLabel(/^Video link/).fill(`https://youtu.be/${YT}?si=tracking&t=12`);
  await humanChecked(visitor);
  await form.getByRole("button", { name: "Send testimonial" }).click();
  await expect(visitor.getByRole("heading", { name: "Thank you!" })).toBeVisible();
  expect(await videos(slug)).toEqual([{ video_provider: "youtube", video_id: YT }]);

  // The owner can watch it on YouTube before approving.
  await page.reload({ waitUntil: "networkidle" });
  const list = page.getByTestId("owner-testimonials");
  await expect(list.getByRole("link", { name: /^Watch on YouTube/ })).toHaveAttribute(
    "href",
    `https://www.youtube.com/watch?v=${YT}`,
  );
  await list.getByRole("button", { name: "Approve the testimonial of Ada Lovelace" }).click();
  await expect(page.getByRole("link", { name: "Approved 1" })).toBeVisible();

  await page.goto(`${testimonials}/walls/new`, { waitUntil: "networkidle" });
  await page.getByLabel("Name", { exact: true }).fill("Home");
  await page.getByRole("button", { name: "Create wall" }).click();
  await expect(page.getByText("Saved. The wall updates within a minute.")).toBeVisible();

  // On the wall: a panel of ours, and nothing asked of YouTube until play is pressed.
  await visitor.goto(`http://${slug}.localhost:4302/testimonials/home`, {
    waitUntil: "networkidle",
  });
  const card = visitor.getByTestId("wall-card");
  const play = card.getByRole("button", { name: "Play video from Ada Lovelace on YouTube" });
  await expect(play).toBeVisible();
  await expect(card.locator("iframe")).toHaveCount(0);
  await expect(card.getByRole("link", { name: /^Watch on YouTube/ })).toHaveAttribute(
    "href",
    `https://www.youtube.com/watch?v=${YT}`,
  );
  expect(asked).toEqual([]);
  expect(await visitor.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    PHONE.width,
  );

  await play.focus();
  await visitor.keyboard.press("Enter");
  const player = card.locator("iframe");
  await expect(player).toHaveAttribute("title", "Ada Lovelace's video on YouTube");
  await expect(player).toHaveAttribute(
    "src",
    `https://www.youtube-nocookie.com/embed/${YT}?autoplay=1`,
  );
  await expect(player).toHaveAttribute("referrerpolicy", "strict-origin-when-cross-origin");
  await expect(player).toHaveAttribute(
    "sandbox",
    "allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox",
  );
  await expect(player).toBeFocused();
  await expect
    .poll(() => asked)
    .toEqual([`https://www.youtube-nocookie.com/embed/${YT}?autoplay=1`]);
});

test("the owner adds a testimonial with a Loom video by hand; a lookalike site is refused", async ({
  page,
}) => {
  await signIn(page);
  const slug = await newProject(page);
  await page.goto(`${app}/dashboard/projects/${slug}/testimonials`, { waitUntil: "networkidle" });
  await openAdd(page, "Type it in");
  const add = page.getByRole("form", { name: "Add a testimonial" });
  await add.getByLabel("Their words", { exact: true }).fill("Saved us a week of work.");
  await add.getByLabel("Their name", { exact: true }).fill("Grace Hopper");
  await add.getByLabel("Rating").selectOption("5");
  await add.getByRole("checkbox", { name: /^I have their permission/ }).check();

  await add.getByLabel(/^Video link/).fill(`https://loom.com.example.net/share/${LOOM}`);
  await add.getByRole("button", { name: "Add testimonial" }).click();
  await expect(
    add.getByText("Paste a YouTube or Loom link to their video, or leave it empty."),
  ).toBeVisible();
  expect(await videos(slug)).toEqual([]);

  await add
    .getByLabel(/^Video link/)
    .fill(`https://www.loom.com/share/Our-onboarding-${LOOM}?sid=x`);
  await add.getByRole("button", { name: "Add testimonial" }).click();
  await expect(add.getByText("Added. It waits for your approval with the others.")).toBeVisible();
  expect(await videos(slug)).toEqual([{ video_provider: "loom", video_id: LOOM }]);
  await closeAdd(page);
  await expect(
    page.getByTestId("owner-testimonials").getByRole("link", { name: /^Watch on Loom/ }),
  ).toHaveAttribute("href", `https://www.loom.com/share/${LOOM}`);
});
