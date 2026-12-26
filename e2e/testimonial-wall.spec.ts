import { expect, type Page, test } from "@playwright/test";
import {
  newWall,
  openAdd,
  openNewProject,
  PHONE,
  projectAddress,
  projectName,
  query,
  signIn,
} from "./form-helpers";
import { app } from "./sign-in-helpers";

// Phase 8 slice 7: walls and widgets. The owner makes walls of approved testimonials; a wall
// shows on its own address (with review markup for its rated ones) and, through the loader,
// on another site, which its allowed sites decide. A carousel works by keyboard and never
// moves by itself; a single wall shows one card. Each view reads the wall's copy; with no
// jobs Worker in the e2e run, that is the database fallback, so every save shows at once.

const CUSTOMER = "http://customer.localhost:4399";
test.use({ permissions: ["local-network-access"] });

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

type Seed = { name: string; rating: number | null; status?: string; tags?: string[] };

/** Testimonials put in directly, oldest first (the queue's own e2e covers approving). */
async function seed(slug: string, rows: Seed[]): Promise<void> {
  const [p] = await query<{ id: string; ws: string }>(
    "select id, workspace_id as ws from project where slug = $1",
    [slug],
  );
  for (const [i, r] of rows.entries()) {
    const id = crypto.randomUUID();
    const post = r.rating === null;
    await query(
      `insert into testimonial (id, workspace_id, project_id, rating, text, author_name, status,
         source, consent_at, consent_by, platform, post_url, posted_on, author_handle, tags, created_at)
       values ($1, $2, $3, $4::smallint, $5, $6, $7, $8, now(), $9, $10, $11, $12::date, $13,
               $14::text[], now() - make_interval(mins => $15::int))`,
      [
        id,
        p?.ws,
        p?.id,
        r.rating,
        `${r.name} says it is lovely.`,
        r.name,
        r.status ?? "approved",
        post ? "social" : "manual",
        "e2e",
        post ? "x" : null,
        post ? `https://x.com/${r.name.toLowerCase()}/status/${i + 1}` : null,
        post ? "2026-12-01" : null,
        post ? r.name.toLowerCase() : null,
        r.tags ?? [],
        rows.length - i,
      ],
    );
  }
}

/** The code to paste on a site, from the Embed button. */
async function embedCode(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Embed", exact: true }).click();
  const code = await page.getByRole("dialog", { name: "Embed" }).locator("pre").textContent();
  await page.keyboard.press("Escape");
  return code ?? "";
}

const wallsPage = (slug: string) => `${app}/dashboard/projects/${slug}/testimonials/walls`;

const preview = (page: Page) => page.getByRole("region", { name: "Preview" });
/** The one-of-a-few buttons and pictures of a wall's settings. */
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const pickRadio = (page: Page, name: string) =>
  page.getByRole("radio", { name, exact: true }).check();

/** Runs a change and waits until the save it causes is answered. */
async function saves(page: Page, change: () => Promise<unknown>): Promise<void> {
  await change();
  const status = page.locator("p[data-state]");
  await expect(status).not.toHaveAttribute("data-state", "saved");
  await expect(status).toHaveAttribute("data-state", "saved");
}

// Platforms' own cards are blocked here (these posts are on X), as by some visitors' browsers, so ours
// stays; the cards themselves are in testimonial-post.spec.ts. No test reaches X.
test.beforeEach(({ context }) =>
  context.route("https://platform.twitter.com/**", (route) => route.abort()),
);

test("the owner makes a wall; it shows approved testimonials with review markup", async ({
  page,
}) => {
  // The wall itself must never reach a platform: X's card is in its own frame.
  const reached: string[] = [];
  page.on("request", (r) => {
    if (/(^|\.)x\.com$/.test(new URL(r.url()).hostname)) reached.push(r.url());
  });
  await signIn(page);
  const slug = await newProject(page);
  await seed(slug, [
    { name: "Ada", rating: 5, tags: ["pricing"] },
    { name: "Grace", rating: 4 },
    { name: "Linus", rating: 3, status: "pending" },
    { name: "Rosa", rating: null },
  ]);

  // Testimonials has a Walls section; with none yet, an empty state.
  await page.setViewportSize(PHONE);
  await page.goto(`${app}/dashboard/projects/${slug}/testimonials`, { waitUntil: "networkidle" });
  const sections = page.getByRole("navigation", { name: "Testimonials sections" });
  await sections.getByRole("link", { name: "Walls" }).click();
  await expect(page).toHaveURL(wallsPage(slug));
  await expect(page.getByRole("heading", { name: "No walls yet" })).toBeVisible();

  // Only a name is asked; the address is made from it.
  await page.getByRole("button", { name: "New wall" }).click();
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText("Give the wall a name.")).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Home page");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByLabel("Address", { exact: true })).toHaveValue("home-page");
  const host = `http://${slug}.localhost:4302`;
  expect(await embedCode(page)).toBe(
    `<div data-papertwig-wall="home-page"></div>\n<script src="${host}/w.js" async></script>`,
  );
  // The preview is the wall: approved ones, newest first. Nothing is wider than a phone.
  await expect(preview(page).getByTestId("wall-card")).toHaveCount(3);
  await expect(preview(page).getByTestId("wall-card").first()).toContainText("Rosa");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    PHONE.width,
  );

  // On its address, at 390px: approved ones only, newest first; the post links back.
  const visitor = await page.context().newPage();
  await visitor.setViewportSize(PHONE);
  await visitor.goto(`${host}/testimonials/home-page`);
  await expect(visitor).toHaveTitle("Testimonials · Acme");
  const cards = visitor.getByTestId("wall-card");
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(0)).toContainText("Rosa says it is lovely.");
  await expect(cards.nth(0)).toContainText("@rosa");
  await expect(cards.nth(1)).toContainText("Grace");
  await expect(cards.nth(2)).toContainText("Rated 5 out of 5");
  await expect(visitor.getByText("Linus")).toHaveCount(0);
  const view = cards.nth(0).getByRole("link", { name: /View on X/ });
  await expect(view).toHaveAttribute("href", "https://x.com/rosa/status/4");
  await expect(view).toHaveAttribute("rel", "nofollow noopener noreferrer ugc");
  // Review markup: the rated two (the post has no rating), on the hosted page only.
  const markup = JSON.parse(
    (await visitor.locator('script[type="application/ld+json"]').textContent()) ?? "{}",
  );
  expect(markup).toMatchObject({
    "@type": "Product",
    name: "Acme",
    aggregateRating: { ratingValue: 4.5, reviewCount: 2 },
  });
  expect(markup.review.map((r: { author: { name: string } }) => r.author.name)).toEqual([
    "Grace",
    "Ada",
  ]);
  // Free shows the badge; the wall's own page may not be framed.
  await expect(visitor.getByText("Made with papertwig")).toBeVisible();
  const hosted = await visitor.request.get(`${host}/testimonials/home-page`);
  expect(hosted.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");

  // Filtered to 5 stars: only Ada. An unknown wall is not found.
  // Until something is chosen to filter by, nothing is saved.
  await press(page, "By tag");
  await expect(page.getByText("Choose a tag or a number of stars.")).toBeVisible();
  await expect(page.getByText("Not saved", { exact: true })).toBeVisible();
  await visitor.reload();
  await expect(cards).toHaveCount(3);
  await saves(page, () => press(page, "5 stars"));
  await expect(preview(page).getByTestId("wall-card")).toHaveCount(1);
  await visitor.reload();
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("Ada");
  expect((await visitor.request.get(`${host}/testimonials/nope`)).status()).toBe(404);

  // Listed, then deleted: its address goes too.
  await page.getByRole("main").getByRole("link", { name: "Walls", exact: true }).last().click();
  await expect(page.getByRole("link", { name: "Home page", exact: true })).toBeVisible();
  await expect(page.getByText("1 of 20 walls")).toBeVisible();
  await expect(page.getByText("Wall, 1 testimonial", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Home page", exact: true }).click();
  await page.getByRole("button", { name: "Delete wall…" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("Wall deleted.")).toBeVisible();
  expect((await visitor.request.get(`${host}/testimonials/home-page`)).status()).toBe(404);
  expect(reached).toEqual([]);
});

test("a carousel embedded on another site works by keyboard; a single wall shows one", async ({
  page,
  context,
}) => {
  test.slow();
  await signIn(page);
  const slug = await newProject(page);
  await seed(
    slug,
    ["Ada", "Grace", "Linus", "Rosa", "Alan"].map((name) => ({ name, rating: 5 })),
  );
  const host = `http://${slug}.localhost:4302`;
  await newWall(page, slug, "Carousel");
  await saves(page, () => pickRadio(page, "Carousel"));
  const snippet = await embedCode(page);

  // Any site may frame it while it lists none.
  const framing = await page.request.get(`${host}/embed/testimonials/carousel`);
  expect(framing.headers()["content-security-policy"]).toContain("frame-ancestors *;");
  expect(framing.headers()["x-frame-options"]).toBeUndefined();

  const site = await context.newPage();
  await site.setViewportSize(PHONE);
  await site.route(`${CUSTOMER}/**`, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="en"><head><title>Customer</title></head><body><h1>Our product</h1>${snippet}</body></html>`,
    }),
  );
  await site.goto(`${CUSTOMER}/`);
  const frame = site.frameLocator('iframe[title="Testimonials"]');
  const row = frame.getByRole("list", { name: "Testimonials" });
  await expect(row.getByRole("listitem")).toHaveCount(5);
  const previous = frame.getByRole("button", { name: "Previous testimonial" });
  const next = frame.getByRole("button", { name: "Next testimonial" });
  await expect(previous).toHaveAttribute("aria-disabled", "true");
  const scrolled = () => row.evaluate((el) => el.scrollLeft);
  expect(await scrolled()).toBe(0);
  // Nothing moves by itself.
  await site.waitForTimeout(1500);
  expect(await scrolled()).toBe(0);
  await next.focus();
  await site.keyboard.press("Enter");
  await expect.poll(scrolled).toBeGreaterThan(0);
  await expect(previous).toHaveAttribute("aria-disabled", "false");
  await expect(next).toBeFocused();
  // The frame grows to its content.
  const iframe = site.locator('iframe[title="Testimonials"]');
  // Slice 8: a video's player may start and go full screen inside the wall's frame.
  await expect(iframe).toHaveAttribute(
    "allow",
    "autoplay; encrypted-media; fullscreen; picture-in-picture",
  );
  await expect.poll(() => iframe.evaluate((f) => f.getBoundingClientRect().height)).not.toBe(480);

  // Listing a site lets only that site frame it.
  await press(page, "Embed");
  const sites = page.getByLabel("Only on these sites");
  await saves(page, () => sites.fill("example.com"));
  const listed = await page.request.get(`${host}/embed/testimonials/carousel`);
  expect(listed.headers()["content-security-policy"]).toContain(
    "frame-ancestors https://example.com;",
  );
  // A bad site is refused with its reason, and the last good one stays.
  await sites.fill("example.com/path");
  await expect(
    page.getByText("Enter a site like example.com or *.example.com on each line, without a path."),
  ).toBeVisible();
  await expect(page.getByText("Not saved. Check Embed.")).toBeVisible();
  const still = await page.request.get(`${host}/embed/testimonials/carousel`);
  expect(still.headers()["content-security-policy"]).toContain(
    "frame-ancestors https://example.com;",
  );
  await saves(page, () => sites.fill("example.com"));

  // A single wall: one card, the newest.
  await newWall(page, slug, "Single");
  await saves(page, () => pickRadio(page, "Single"));
  const visitor = await context.newPage();
  await visitor.setViewportSize(PHONE);
  await visitor.goto(`${host}/testimonials/single`);
  await expect(visitor.getByTestId("wall-card")).toHaveCount(1);
  await expect(visitor.getByTestId("wall-card")).toContainText("Alan");
});

test("rows move until stopped, and stand still for those who ask; spotlight and list show all", async ({
  page,
  browser,
}) => {
  await signIn(page);
  const slug = await newProject(page);
  await seed(
    slug,
    ["Ada", "Grace", "Linus", "Rosa", "Alan", "Edith", "Mary", "Tim"].map((name) => ({
      name,
      rating: 5,
    })),
  );
  const embed = `http://${slug}.localhost:4302/embed/testimonials/home`;
  await newWall(page, slug, "Home");
  await saves(page, () => pickRadio(page, "Rows"));

  const visitor = await browser.newPage({ viewport: PHONE });
  await visitor.goto(embed);
  const lists = visitor.getByRole("list", { name: /^Testimonials, row/ });
  await expect(lists).toHaveCount(2);
  // The loop's copies are for the eye only: four in each row, once.
  await expect(lists.getByRole("listitem")).toHaveCount(8);
  // An embed is the cards alone, without the page's heading.
  await expect(visitor.getByRole("heading")).toHaveCount(0);
  const x = () => lists.first().evaluate((el) => el.getBoundingClientRect().x);
  const start = await x();
  await expect.poll(x).toBeLessThan(start);
  await visitor.getByRole("button", { name: "Stop the testimonials moving" }).click();
  await expect(visitor.getByRole("button", { name: "Move the testimonials" })).toBeVisible();
  await visitor.waitForTimeout(100);
  const stopped = await x();
  await visitor.waitForTimeout(700);
  expect(await x()).toBe(stopped);
  expect(await visitor.evaluate(() => document.documentElement.scrollWidth)).toBe(PHONE.width);

  await visitor.emulateMedia({ reducedMotion: "reduce" });
  await visitor.reload();
  const still = await x();
  await visitor.waitForTimeout(700);
  expect(await x()).toBe(still);
  await expect(visitor.getByRole("button", { name: /testimonials/ })).toHaveCount(0);

  for (const layout of ["Spotlight", "List"]) {
    await saves(page, () => pickRadio(page, layout));
    await visitor.reload();
    await expect(
      visitor.getByRole("list", { name: "Testimonials", exact: true }).getByRole("listitem"),
      layout,
    ).toHaveCount(8);
    expect(await visitor.evaluate(() => document.documentElement.scrollWidth)).toBe(PHONE.width);
  }
  await visitor.close();
});

test("a wall picked by hand shows only those ticked, and a taken address is refused", async ({
  page,
}) => {
  await signIn(page);
  const slug = await newProject(page);
  await seed(slug, [
    { name: "Ada", rating: 5 },
    { name: "Grace", rating: 4 },
    { name: "Linus", rating: 3 },
  ]);
  await newWall(page, slug, "Picked");
  await press(page, "By hand");
  await expect(page.getByText("Tick at least one.")).toBeVisible();
  await page.getByRole("checkbox", { name: /^Ada/ }).click();
  await saves(page, () => page.getByRole("checkbox", { name: /^Linus/ }).click());
  const visitor = await page.context().newPage();
  await visitor.goto(`http://${slug}.localhost:4302/testimonials/picked`);
  const cards = visitor.getByTestId("wall-card");
  await expect(cards).toHaveCount(2);
  await expect(visitor.getByText("Grace")).toHaveCount(0);

  // The same name gets the next address; one that is taken is refused, a free one moves it.
  await newWall(page, slug, "Picked");
  const address = page.getByLabel("Address", { exact: true });
  await expect(address).toHaveValue("picked-2");
  await address.fill("picked");
  await press(page, "Change");
  await expect(page.getByText("Another wall has this address. Choose another.")).toBeVisible();
  await expect(address).toHaveValue("picked");
  await address.fill("Pricing");
  await press(page, "Change");
  await expect(page.getByText(`${slug}.localhost:4302/testimonials/pricing`)).toBeVisible();
  const at = (path: string) =>
    visitor.request
      .get(`http://${slug}.localhost:4302/testimonials/${path}`)
      .then((r) => r.status());
  expect(await at("pricing")).toBe(200);
  expect(await at("picked-2")).toBe(404);

  // Its look and name are kept, and the public page wears the look.
  await saves(page, () => pickRadio(page, "Cobalt"));
  await saves(page, () => page.getByLabel("Name", { exact: true }).fill("Prices"));
  await page.reload();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Prices");
  await expect(page.getByRole("radio", { name: "Cobalt", exact: true })).toBeChecked();
  await visitor.goto(`http://${slug}.localhost:4302/testimonials/pricing`);
  await expect(visitor.locator("main > div")).toHaveCSS("background-color", "rgb(36, 54, 201)");
});

// Phase 8 exit gate: a wall's photo is served from its copy at /files/testimonial/<wall>/<id>,
// cached for five minutes, and goes once its testimonial leaves the wall; a wall's page
// counts one view; the owner's Open marks the browser as the owner's (the server
// then drops its views: pages lib/events.test.ts); the dashboard shows the counts.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

test("a wall's photo comes from its copy; its page counts one view, never the owner's", async ({
  page,
  browser,
}) => {
  await signIn(page);
  const slug = await newProject(page);
  const host = `http://${slug}.localhost:4302`;
  await page.goto(`${app}/dashboard/projects/${slug}/testimonials`, { waitUntil: "networkidle" });
  await openAdd(page, "Type it in");
  const add = page.getByRole("form", { name: "Add a testimonial" });
  await add.getByLabel("Their words", { exact: true }).fill("Ada says it is lovely.");
  await add.getByLabel("Their name", { exact: true }).fill("Ada");
  await add.getByLabel("Rating").selectOption("5");
  await add
    .getByLabel(/^Their photo/)
    .setInputFiles({ name: "ada.png", mimeType: "image/png", buffer: PNG });
  await add.getByRole("checkbox", { name: /^I have their permission/ }).check();
  await add.getByRole("button", { name: "Add testimonial" }).click();
  await expect(add.getByText("Added. It waits for your approval with the others.")).toBeVisible();
  const [row] = await query<{ id: string }>(
    "update testimonial set status = 'approved' where project_id = (select id from project where slug = $1) returning id",
    [slug],
  );
  await newWall(page, slug, "Home page");
  const wallPage = page.url().split("?")[0] ?? "";

  // A visitor (no owner's cookie): one view, answered 204, and the photo from the wall.
  const visitor = await (await browser.newContext()).newPage();
  const sent: unknown[] = [];
  const statuses: number[] = [];
  visitor.on("request", (r) => {
    if (r.url() === `${host}/api/events`) sent.push(r.postDataJSON());
  });
  visitor.on("response", (r) => {
    if (r.url() === `${host}/api/events`) statuses.push(r.status());
  });
  await visitor.goto(`${host}/testimonials/home-page`);
  const photo = visitor.getByTestId("wall-card").locator("img");
  await expect(photo).toHaveAttribute("src", `/files/testimonial/home-page/${row?.id}`);
  await expect.poll(() => photo.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1);
  await expect.poll(() => statuses).toEqual([204]);
  expect(sent).toEqual([{ wall: "home-page", kind: "view" }]);
  const served = await visitor.request.get(`${host}/files/testimonial/home-page/${row?.id}`);
  expect(served.status()).toBe(200);
  expect(served.headers()["cache-control"]).toBe("public, max-age=300");
  expect(served.headers()["content-type"]).toBe("image/png");
  // The old address is gone, and another wall's address does not serve it.
  expect((await visitor.request.get(`${host}/files/testimonial/${row?.id}`)).status()).toBe(404);
  expect((await visitor.request.get(`${host}/files/testimonial/nope/${row?.id}`)).status()).toBe(
    404,
  );

  // Rejected: off the wall, so its photo is no longer served.
  await query("update testimonial set status = 'rejected' where id = $1", [row?.id]);
  expect(
    (await visitor.request.get(`${host}/files/testimonial/home-page/${row?.id}`)).status(),
  ).toBe(404);

  // The owner's Open goes through the signed link and marks this browser.
  await page.goto(wallPage);
  const [opened] = await Promise.all([
    page.context().waitForEvent("page"),
    page.getByRole("link", { name: /^Open/ }).click(),
  ]);
  await expect(opened).toHaveURL(`${host}/testimonials/home-page`);
  const self = (await page.context().cookies(host)).find((c) => c.name === "pt_self");
  expect(self).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });

  // The counts, from stats_daily rows as the hourly rollup writes them.
  const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
  for (const [n, views] of [
    [0, 3],
    [10, 40],
    [40, 500],
  ] as const) {
    await query(
      `insert into stats_daily (workspace_id, resource_type, resource_id, day, views)
       select workspace_id, 'wall', id, $2, $3 from testimonial_wall where id = $1`,
      [wallPage.split("/").at(-1), day(n), views],
    );
  }
  await page.reload();
  await expect(page.getByText("43 views in 30 days")).toBeVisible();
  await page.goto(wallsPage(slug));
  await expect(page.getByText("43 views in 30 days")).toBeVisible();
});
