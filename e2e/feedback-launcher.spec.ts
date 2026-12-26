import { expect, type Page, test } from "@playwright/test";
import { openNewProject, PHONE, projectAddress, projectName, query, signIn } from "./form-helpers";
import { app, uniqueIp } from "./sign-in-helpers";

// Phase 7 slice 9: the feedback launcher on a customer's site. The owner copies the code
// from Feedback › Collect; on the customer's page (served by Playwright on its own origin,
// as in embed.spec.ts) a "What's new" button shows, with a dot for an unseen post. It opens a
// read-only drawer with the latest posts and top ideas, whose links open the board in a new
// tab; it closes with Escape (from inside the frame) or a click outside, and the dot stays
// gone until a newer post. Nothing shows while the board is closed. No jobs Worker runs
// here, so the pages Worker reads the board from Postgres each time (lib/board.ts). Phase 10:
// the roadmap and the changelog can be put in a page of the site too.

const CUSTOMER = "http://customer.localhost:4399";

test.use({ permissions: ["local-network-access"] });

type Board = { ws: string; board: string; project: string };

async function newBoard(page: Page): Promise<{ slug: string; b: Board }> {
  const slug = `e2e-${crypto.randomUUID().slice(0, 8)}`;
  await page.goto(`${app}/dashboard/projects`);
  await openNewProject(page);
  await projectName(page).fill("Acme");
  await projectAddress(page).fill(slug);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/projects/${slug}`);
  await page.goto(`${app}/dashboard/projects/${slug}/feedback`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Open feedback board" }).click();
  await expect(page.getByText("No ideas on the board yet.")).toBeVisible();
  const [b] = await query<Board>(
    `select b.workspace_id as ws, b.id as board, p.id as project
     from board b join project p on p.id = b.project_id where p.slug = $1`,
    [slug],
  );
  if (!b) throw new Error("no board");
  return { slug, b };
}

async function addIdea(b: Board, title: string, status: string, votes: number): Promise<void> {
  const id = crypto.randomUUID();
  await query(
    "insert into idea (id, workspace_id, board_id, title, status) values ($1, $2, $3, $4, $5)",
    [id, b.ws, b.board, title, status],
  );
  for (let i = 0; i < votes; i++) {
    const voter = crypto.randomUUID();
    await query(
      `insert into voter (id, workspace_id, project_id, email_normalised, email_canonical, confirmed_at)
       values ($1, $2, $3, $4, $4, now())`,
      [voter, b.ws, b.project, `voter-${voter}@example.test`],
    );
    await query(
      "insert into vote (workspace_id, idea_id, voter_id, confirmed_at) values ($1, $2, $3, now())",
      [b.ws, id, voter],
    );
  }
}

async function addPost(b: Board, slug: string, title: string, body: string, at: Date) {
  await query(
    `insert into changelog_post (id, workspace_id, board_id, slug, title, body_md, tags, status, published_at)
     values ($1, $2, $3, $4, $5, $6, '{new}', 'published', $7)`,
    [crypto.randomUUID(), b.ws, b.board, slug, title, body, at],
  );
}

/** The customer's page with the launcher code; routing the board also turns the cache off. */
async function customerPage(page: Page, site: string, code: string): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const ip = uniqueIp();
  await page.route(`${site}/**`, (route) =>
    route.continue({ headers: { ...route.request().headers(), "cf-connecting-ip": ip } }),
  );
  await page.route(`${CUSTOMER}/**`, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="en"><head><title>Customer</title></head><body><h1>Our product</h1>${code}<script>document.body.dataset.hostOk = "1";</script></body></html>`,
    }),
  );
  await page.goto(`${CUSTOMER}/`);
  await expect(page.locator("body[data-host-ok='1']")).toBeAttached();
  return errors;
}

test("the launcher: a dot for new posts, a drawer of updates and ideas, gone when closed", async ({
  page,
  context,
  request,
}) => {
  test.slow();
  await signIn(page);
  const { slug, b } = await newBoard(page);
  const site = `http://${slug}.localhost:4302`;

  // The code, from Feedback › Collect.
  await page.goto(`${app}/dashboard/projects/${slug}/feedback?tab=collect`, {
    waitUntil: "networkidle",
  });
  const section = page.getByRole("region", { name: "Embed" });
  const code = (await section.getByTestId("embed-snippet").textContent()) ?? "";
  expect(code).toBe(
    `<div data-papertwig-feedback></div>\n<script src="${site}/w.js" async></script>`,
  );
  await expect(section.getByRole("button", { name: "Copy the code for your site" })).toBeVisible();
  // Its own words go into the code and onto the picture of the button.
  await section.getByLabel("Words on the button").fill("Updates & ideas");
  await expect(section.getByTestId("embed-snippet")).toContainText(
    'data-papertwig-label="Updates &amp; ideas"',
  );
  await page.getByRole("button", { name: "Your site", exact: true }).click();
  await expect(page.getByTestId("preview-site")).toContainText("Updates & ideas");

  await addIdea(b, "Export to CSV", "open", 2);
  await addIdea(b, "Dark mode", "planned", 1);
  await addIdea(b, "Waiting for review", "pending", 5);
  await addIdea(b, "Shipped already", "shipped", 9);
  await addPost(
    b,
    "faster",
    "Faster pages",
    "Pages now load **twice** as fast & feel snappier.",
    new Date(Date.now() - 60_000),
  );

  // Any site may frame the drawer; any site may read the latest date.
  const drawerRes = await request.get(`${site}/embed/feedback`);
  expect(drawerRes.status()).toBe(200);
  expect(drawerRes.headers()["content-security-policy"]).toContain("frame-ancestors *;");
  expect(drawerRes.headers()["x-frame-options"]).toBeUndefined();
  const latestRes = await request.get(`${site}/embed/feedback/latest`);
  expect(latestRes.headers()["access-control-allow-origin"]).toBe("*");
  expect(await latestRes.json()).toEqual({ latest: expect.any(String) });

  // On the customer's site: the button with its dot.
  const visitor = await context.newPage();
  const errors = await customerPage(visitor, site, code);
  const button = visitor.getByRole("button", { name: "What's new, new updates" });
  await expect(button).toBeVisible();
  await expect(visitor.locator("papertwig-launcher .dot")).toBeVisible();

  // Open: the drawer, with the post's excerpt and the open and planned ideas, most votes first.
  await button.click();
  const drawer = visitor.getByRole("dialog", { name: "What's new" });
  await expect(drawer).toBeVisible();
  const frame = visitor.frameLocator('iframe[title="What\'s new"]');
  await expect(frame.getByRole("heading", { name: "What's new", level: 1 })).toBeVisible();
  const post = frame.getByTestId("launcher-post");
  await expect(post).toHaveCount(1);
  await expect(post.getByRole("link", { name: "Faster pages" })).toHaveAttribute(
    "target",
    "_blank",
  );
  await expect(post).toContainText("Pages now load twice as fast & feel snappier.");
  await expect(post.getByTestId("post-tag")).toHaveText("New");
  const ideas = frame.getByTestId("launcher-idea");
  await expect(ideas).toHaveCount(2);
  await expect(ideas.nth(0)).toContainText("Export to CSV");
  await expect(ideas.nth(0)).toContainText("2 votes");
  await expect(ideas.nth(1)).toContainText("Dark mode");
  await expect(ideas.nth(1).getByTestId("idea-status")).toHaveText("Planned");
  await expect(frame.getByRole("button")).toHaveCount(0);

  // Escape inside the frame closes it; focus goes back to the button, now without its dot.
  await frame.getByRole("heading", { name: "What's new", level: 1 }).click();
  await visitor.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  const plain = visitor.getByRole("button", { name: "What's new", exact: true });
  await expect(plain).toBeFocused();
  await expect(visitor.locator("papertwig-launcher .dot")).toBeHidden();

  // The dot stays gone on the next visit, until a newer post.
  await visitor.reload();
  await expect(plain).toBeVisible();
  await addPost(b, "export", "Export is here", "Download your ideas.", new Date());
  await visitor.reload();
  await expect(visitor.getByRole("button", { name: "What's new, new updates" })).toBeVisible();

  // Its links open the board in a new tab; a click outside closes it.
  await visitor.getByRole("button", { name: /What's new/ }).click();
  await expect(frame.getByTestId("launcher-post")).toHaveCount(2);
  await expect(frame.getByTestId("launcher-post").first()).toContainText("Export is here");
  const [board] = await Promise.all([
    context.waitForEvent("page"),
    frame.getByRole("link", { name: "Suggest an idea" }).click(),
  ]);
  await expect(board).toHaveURL(`${site}/feedback`);
  await board.close();
  await expect(frame.getByRole("link", { name: "See all ideas" })).toHaveAttribute(
    "href",
    "/feedback",
  );
  await expect(frame.getByRole("link", { name: "All updates" })).toHaveAttribute(
    "href",
    "/changelog",
  );
  await visitor.mouse.click(20, 300);
  await expect(drawer).toBeHidden();

  // A phone: the drawer takes the whole width, with nothing to scroll sideways.
  await visitor.setViewportSize(PHONE);
  await visitor.getByRole("button", { name: /What's new/ }).click();
  await expect(drawer).toBeVisible();
  const box = await drawer.boundingBox();
  expect(box?.width).toBe(PHONE.width);
  expect(box?.height).toBe(PHONE.height);
  const width = await frame.locator("html").evaluate((h) => h.scrollWidth);
  expect(width).toBeLessThanOrEqual(PHONE.width);
  await drawer.getByRole("button", { name: "Close" }).click();
  await expect(drawer).toBeHidden();
  expect(errors).toEqual([]);

  // A closed board: no button, and the drawer is not found.
  await query("update board set enabled = false where id = $1", [b.board]);
  const closed = await context.newPage();
  const latest = closed.waitForResponse(`${site}/embed/feedback/latest`);
  await customerPage(closed, site, code);
  expect((await latest).status()).toBe(404);
  await expect(closed.locator("papertwig-launcher")).toHaveCount(0);
  expect((await request.get(`${site}/embed/feedback`)).status()).toBe(404);
});

test("the roadmap and the changelog in a customer's page: for reading, gone when closed", async ({
  page,
  context,
  request,
}) => {
  test.slow();
  await signIn(page);
  const { slug, b } = await newBoard(page);
  const site = `http://${slug}.localhost:4302`;
  await addIdea(b, "Dark mode", "planned", 2);
  await addIdea(b, "Still open", "open", 1);
  await addPost(
    b,
    "faster",
    "Faster pages",
    "See [the guide](https://example.com/guide).",
    new Date(Date.now() - 60_000),
  );

  // Each one's code, from Feedback › Collect, with a picture of it on a site.
  await page.goto(`${app}/dashboard/projects/${slug}/feedback?tab=collect`, {
    waitUntil: "networkidle",
  });
  const section = page.getByRole("region", { name: "Embed" });
  const codeOf = async (tab: "Roadmap" | "Changelog") => {
    await section.getByRole("button", { name: tab }).click();
    const code = `<div data-papertwig-board="${tab.toLowerCase()}"></div>\n<script src="${site}/w.js" async></script>`;
    await expect(section.getByTestId("embed-snippet")).toHaveText(code);
    return code;
  };
  const roadmapCode = await codeOf("Roadmap");
  await expect(page.getByTestId("preview-site")).toContainText("Dark mode");
  const changelogCode = await codeOf("Changelog");
  await expect(page.getByTestId("preview-site")).toContainText("Faster pages");

  // Any site may frame these two; the board's own pages still refuse.
  for (const [path, allowed] of [
    ["/embed/roadmap", true],
    ["/embed/changelog", true],
    ["/roadmap", false],
    ["/changelog", false],
  ] as const) {
    const headers = (await request.get(`${site}${path}`)).headers();
    expect(headers["content-security-policy"], path).toContain(
      `frame-ancestors ${allowed ? "*" : "'none'"};`,
    );
    expect(headers["x-frame-options"], path).toBe(allowed ? undefined : "DENY");
  }

  // The roadmap: as tall as its content, its ideas opening the board in a new tab.
  const visitor = await context.newPage();
  const errors = await customerPage(visitor, site, roadmapCode);
  const roadmap = visitor.frameLocator('iframe[title="Roadmap"]');
  const planned = roadmap.getByTestId("roadmap-planned");
  await expect(planned.getByRole("link", { name: "Dark mode" })).toBeVisible();
  await expect(roadmap.getByText("Still open")).toHaveCount(0);
  await expect(roadmap.getByRole("button")).toHaveCount(0);
  await expect
    .poll(async () => {
      const content = await roadmap.locator("body").evaluate((e) => e.scrollHeight);
      const frame = await visitor.locator("iframe").evaluate((e) => e.clientHeight);
      return frame - content;
    })
    .toBe(0);
  const [idea] = await Promise.all([
    context.waitForEvent("page"),
    planned.getByRole("link", { name: "Dark mode" }).click(),
  ]);
  await expect(idea).toHaveURL(new RegExp(`^${site}/feedback/[0-9a-f-]{36}$`));
  await idea.close();

  // The changelog on a phone: tags change it in place; a post's own links leave the frame.
  const reader = await context.newPage();
  await reader.setViewportSize(PHONE);
  errors.push(...(await customerPage(reader, site, changelogCode)));
  const changelog = reader.frameLocator('iframe[title="Changelog"]');
  await expect(changelog.getByTestId("changelog-post")).toHaveCount(1);
  await changelog.getByRole("link", { name: "Fixed" }).click();
  await expect(changelog.getByText("No Fixed posts yet.")).toBeVisible();
  await changelog.getByRole("link", { name: "All", exact: true }).click();
  await expect(changelog.getByTestId("changelog-post")).toHaveCount(1);
  await context.route("https://example.com/**", (route) => route.fulfill({ body: "The guide" }));
  const [guide] = await Promise.all([
    context.waitForEvent("page"),
    changelog.getByRole("link", { name: "the guide" }).click(),
  ]);
  await expect(guide).toHaveURL("https://example.com/guide");
  await expect(changelog.getByRole("link", { name: "All updates" })).toHaveAttribute(
    "href",
    "/changelog",
  );
  const width = await changelog.locator("html").evaluate((h) => [h.scrollWidth, h.clientWidth]);
  expect(width[0]).toBe(width[1]);
  expect(errors).toEqual([]);

  // A closed board leaves nothing on the site.
  await query("update board set enabled = false where id = $1", [b.board]);
  await visitor.reload();
  await expect
    .poll(() => visitor.locator("iframe").evaluate((e) => e.clientHeight), { timeout: 15_000 })
    .toBe(0);
});
