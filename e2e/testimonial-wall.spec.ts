import { expect, type Page, test } from "@playwright/test";
import { openNewProject, PHONE, projectAddress, projectName, query, signIn } from "./form-helpers";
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

const wallsPage = (slug: string) => `${app}/dashboard/projects/${slug}/testimonials/walls`;

/** Makes a wall through the dashboard and returns its settings page's URL. */
async function newWall(
  page: Page,
  slug: string,
  name: string,
  set: (form: Page) => Promise<void> = async () => {},
): Promise<void> {
  await page.goto(`${wallsPage(slug)}/new`, { waitUntil: "networkidle" });
  await page.getByLabel("Name", { exact: true }).fill(name);
  await set(page);
  await page.getByRole("button", { name: "Create wall" }).click();
  await expect(page.getByText("Saved. The wall updates within a minute.")).toBeVisible();
}

test("the owner makes a wall; it shows approved testimonials with review markup", async ({
  page,
}) => {
  // The wall must never reach a platform: a post is only linked.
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
  await page.getByRole("link", { name: "New wall" }).click();
  await expect(page).toHaveURL(`${wallsPage(slug)}/new`);

  // The address follows the name until it is typed.
  await page.getByLabel("Name", { exact: true }).fill("Home page");
  await expect(page.getByLabel("Address", { exact: true })).toHaveValue("home-page");
  await page.getByRole("button", { name: "Create wall" }).click();
  await expect(page.getByText("Saved. The wall updates within a minute.")).toBeVisible();
  const embed = page.getByRole("region", { name: "Put it on your site" });
  const host = `http://${slug}.localhost:4302`;
  await expect(embed.locator("pre")).toHaveText(
    `<div data-papertwig-wall="home-page"></div>\n<script src="${host}/w.js" async></script>`,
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
  await page.getByRole("radio", { name: "By tag or rating" }).check();
  await page.getByLabel("Minimum rating").selectOption("5");
  await page.getByRole("button", { name: "Save wall" }).click();
  await expect(page.getByText("Saved. The wall updates within a minute.")).toBeVisible();
  await visitor.reload();
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText("Ada");
  expect((await visitor.request.get(`${host}/testimonials/nope`)).status()).toBe(404);

  // Listed, then deleted: its address goes too.
  await page.getByRole("link", { name: "All walls" }).click();
  await expect(page.getByRole("link", { name: "Home page", exact: true })).toBeVisible();
  await expect(page.getByText("1 of 20")).toBeVisible();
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
  await newWall(page, slug, "Carousel", async (form) => {
    await form.getByRole("radio", { name: /^Carousel/ }).check();
  });
  const snippet = (
    (await page
      .getByRole("region", { name: "Put it on your site" })
      .locator("pre")
      .textContent()) ?? ""
  ).trim();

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
  await page.getByLabel("Sites that may embed it").fill("example.com");
  await page.getByRole("button", { name: "Save wall" }).click();
  await expect(page.getByText("Saved. The wall updates within a minute.")).toBeVisible();
  const listed = await page.request.get(`${host}/embed/testimonials/carousel`);
  expect(listed.headers()["content-security-policy"]).toContain(
    "frame-ancestors https://example.com;",
  );
  // A bad site is refused with its reason.
  await page.getByLabel("Sites that may embed it").fill("example.com/path");
  await page.getByRole("button", { name: "Save wall" }).click();
  await expect(
    page.getByText("Enter a site like example.com or *.example.com on each line, without a path."),
  ).toBeVisible();

  // A single wall: one card, the newest.
  await newWall(page, slug, "Single", async (form) => {
    await form.getByRole("radio", { name: /^Single testimonial/ }).check();
  });
  const visitor = await context.newPage();
  await visitor.setViewportSize(PHONE);
  await visitor.goto(`${host}/testimonials/single`);
  await expect(visitor.getByTestId("wall-card")).toHaveCount(1);
  await expect(visitor.getByTestId("wall-card")).toContainText("Alan");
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
  await newWall(page, slug, "Picked", async (form) => {
    await form.getByRole("radio", { name: "Picked by hand" }).check();
    await form.getByRole("button", { name: "Create wall" }).click();
    await expect(
      form.getByText("Tick at least one testimonial, or show all approved testimonials."),
    ).toBeVisible();
    await form.getByRole("checkbox", { name: /^Ada/ }).click();
    await form.getByRole("checkbox", { name: /^Linus/ }).click();
    await expect(form.getByText("2 of up to 100 picked.")).toBeVisible();
  });
  const visitor = await page.context().newPage();
  await visitor.goto(`http://${slug}.localhost:4302/testimonials/picked`);
  const cards = visitor.getByTestId("wall-card");
  await expect(cards).toHaveCount(2);
  await expect(visitor.getByText("Grace")).toHaveCount(0);

  await page.goto(`${wallsPage(slug)}/new`, { waitUntil: "networkidle" });
  await page.getByLabel("Name", { exact: true }).fill("Picked");
  await page.getByRole("button", { name: "Create wall" }).click();
  await expect(page.getByText("Another wall has this address. Choose another.")).toBeVisible();
  // What was typed stays.
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Picked");
});
