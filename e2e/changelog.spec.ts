import { expect, type Page, test } from "@playwright/test";
import {
  openNewProject,
  PHONE,
  projectAddress,
  projectName,
  query,
  signIn,
  subscribe,
} from "./form-helpers";
import { app, localEnv } from "./sign-in-helpers";

// Phase 7 slice 6: Acorn Feedback's changelog. The owner writes a draft in Markdown and
// previews it; a draft is never public; published, it shows on /changelog with its tags, on
// its own page and in the RSS feed, with any HTML or script links dropped. Its address is
// fixed once published; an edit shows in place; unpublished it's gone; then deleted. No
// jobs Worker runs here, so the pages Worker reads the changelog from Postgres each time
// (lib/changelog.ts), as on a first view.

async function newBoard(page: Page): Promise<string> {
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
  return slug;
}

const BODY = [
  "# What changed",
  "",
  "You can now switch to **dark mode** in Settings.",
  "",
  "- Follows your system",
  "- [Read more](https://example.com/dark)",
  "",
  '<script>window.hacked = true</script><img src="x" onerror="window.hacked = true">',
  "[click me](javascript:window.hacked=true) ![tracker](http://example.com/a.png)",
].join("\n");

test("the changelog: a draft stays private; published it shows, safely, with RSS", async ({
  page,
  context,
  request,
}) => {
  test.slow();
  await signIn(page);
  const slug = await newBoard(page);
  const feedback = `${app}/dashboard/projects/${slug}/feedback`;
  const site = `http://${slug}.localhost:4302`;

  // The Changelog tab, empty; a new post with a tag, previewed before saving.
  await page
    .getByRole("navigation", { name: "Feedback sections" })
    .getByRole("link", { name: "Changelog" })
    .click();
  await expect(page.getByText("No posts yet.")).toBeVisible();
  await page.getByRole("link", { name: "New post" }).click();
  await expect(page).toHaveURL(/\/changelog\/new$/);
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Title").fill("Dark mode is here");
  await expect(page.getByRole("textbox", { name: "Address" })).toHaveAttribute(
    "placeholder",
    "dark-mode-is-here",
  );
  await page.getByRole("button", { name: "New", exact: true }).click();
  const text = page.getByRole("textbox", { name: "Post" });
  // The format buttons write the Markdown, and undo takes it back.
  await text.fill("Dark mode");
  await text.selectText();
  await page.getByRole("button", { name: "Bold" }).click();
  await expect(text).toHaveValue("**Dark mode**");
  await page.getByRole("button", { name: "Bold" }).click();
  await expect(text).toHaveValue("Dark mode");
  await page.getByRole("button", { name: "Heading" }).click();
  await expect(text).toHaveValue("## Dark mode");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(text).toHaveValue("Dark mode");
  await text.fill(BODY);
  const previewing = page.getByRole("button", { name: "Preview" });
  await previewing.click();
  const preview = page.getByTestId("post-preview");
  await expect(preview.getByRole("heading", { name: "What changed", level: 2 })).toBeVisible();
  await expect(preview.locator("strong")).toHaveText("dark mode");
  await expect(preview.locator("script, [onerror]")).toHaveCount(0);
  await previewing.click();
  await expect(text).toHaveValue(BODY);
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/feedback\/changelog\/[0-9a-f-]{36}\?saved=1$/);
  await expect(page.getByTestId("post-status")).toHaveText("Draft");
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  const editor = page.url().replace(/\?.*$/, "");

  // A draft is never public.
  const visitor = await context.newPage();
  await visitor.setViewportSize(PHONE);
  await visitor.goto(`${site}/feedback`);
  await visitor.getByRole("link", { name: "Changelog" }).click();
  await expect(visitor).toHaveURL(`${site}/changelog`);
  await expect(visitor.getByRole("heading", { name: "Changelog", level: 1 })).toBeVisible();
  await expect(visitor.getByText("No updates yet.")).toBeVisible();
  expect((await visitor.goto(`${site}/changelog/dark-mode-is-here`))?.status()).toBe(404);

  // A shorter address, then published.
  await page.getByRole("textbox", { name: "Address" }).fill("dark-mode");
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByTestId("post-status")).toHaveText("Published");
  await expect(page.getByRole("region", { name: "Address" })).toContainText("/changelog/dark-mode");
  await expect(page.getByRole("textbox", { name: "Address" })).toHaveCount(0);

  // On the changelog: its tag and text, with the HTML and the script link dropped.
  await visitor.goto(`${site}/changelog`, { waitUntil: "networkidle" });
  const post = visitor.getByTestId("changelog-post");
  await expect(post.getByRole("heading", { name: "Dark mode is here" })).toBeVisible();
  await expect(post.getByTestId("post-tag")).toHaveText("New");
  await expect(post.locator("strong")).toHaveText("dark mode");
  await expect(post.getByRole("link", { name: "Read more" })).toHaveAttribute(
    "rel",
    "nofollow noopener noreferrer",
  );
  await expect(post.locator("script, [onerror], img, a[href^='javascript']")).toHaveCount(0);
  await expect(post.getByText("click me")).toBeVisible();
  expect(await visitor.evaluate(() => "hacked" in window)).toBe(false);
  const width = await visitor.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(PHONE.width);

  // Filtered by tag.
  await visitor.getByRole("link", { name: "Fixed" }).click();
  await expect(visitor).toHaveURL(`${site}/changelog?tag=fixed`);
  await expect(visitor.getByText("No Fixed posts yet.")).toBeVisible();
  await visitor.getByRole("link", { name: "All", exact: true }).click();
  await expect(post).toHaveCount(1);

  // Its own page, and the feed.
  await post.getByRole("link", { name: "Dark mode is here" }).click();
  await expect(visitor).toHaveURL(`${site}/changelog/dark-mode`);
  await expect(visitor.getByRole("heading", { name: "Dark mode is here", level: 1 })).toBeVisible();
  const feed = await request.get(`${site}/changelog/rss.xml`);
  expect(feed.headers()["content-type"]).toContain("application/rss+xml");
  const xml = await feed.text();
  expect(xml).toContain(`<link>${site}/changelog/dark-mode</link>`);
  expect(xml).toContain("<![CDATA[Dark mode is here]]>");
  expect(xml).toContain("<strong>dark mode</strong>");
  expect(xml).not.toContain("<script");

  // An edit shows in place, at the same address.
  await page.getByLabel("Title").fill("Dark mode, finally");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await visitor.reload();
  await expect(
    visitor.getByRole("heading", { name: "Dark mode, finally", level: 1 }),
  ).toBeVisible();

  // Unpublished: gone, and back in the list as a draft.
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Unpublish" }).click();
  await expect(page.getByTestId("post-status")).toHaveText("Draft");
  expect((await visitor.goto(`${site}/changelog/dark-mode`))?.status()).toBe(404);
  await page.goto(`${feedback}?tab=changelog`);
  const list = page.getByTestId("owner-posts");
  await expect(list.getByRole("link", { name: "Dark mode, finally" })).toBeVisible();
  await expect(list.getByText("Draft", { exact: true })).toBeVisible();

  // Deleted, after a second click.
  await page.goto(editor, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Delete…" }).click();
  await page
    .getByRole("dialog", { name: "Delete this post?" })
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(page).toHaveURL(`${feedback}?tab=changelog`);
  await expect(page.getByText("No posts yet.")).toBeVisible();
});

// Phase 7 slice 7: the post links the ideas it shipped. On Free it says paid plans email
// the voters; on a paid plan, publishing marks the idea Shipped and queues the emails (the
// outbox row: no jobs Worker runs here to send them). Visitors see the links both ways.
// The voter's unsubscribe link asks first, then works; mail clients' one-click post too.

/** Adds an idea to the project's board with one confirmed voter, straight in the database. */
async function ideaWithVoter(projectSlug: string, title: string): Promise<string> {
  const [b] = await query<{ ws: string; board: string; project: string }>(
    `select b.workspace_id as ws, b.id as board, p.id as project
     from board b join project p on p.id = b.project_id where p.slug = $1`,
    [projectSlug],
  );
  if (!b) throw new Error("no board");
  const ideaId = crypto.randomUUID();
  const voterId = crypto.randomUUID();
  const email = `voter-${voterId}@example.test`;
  await query(
    `insert into idea (id, workspace_id, board_id, title, status) values ($1, $2, $3, $4, 'open')`,
    [ideaId, b.ws, b.board, title],
  );
  await query(
    `insert into voter (id, workspace_id, project_id, email_normalised, email_canonical, confirmed_at)
     values ($1, $2, $3, $4, $4, now())`,
    [voterId, b.ws, b.project, email],
  );
  await query(
    `insert into vote (workspace_id, idea_id, voter_id, confirmed_at) values ($1, $2, $3, now())`,
    [b.ws, ideaId, voterId],
  );
  // The board's copy is built again on the next view (no jobs Worker here).
  return voterId;
}

/** The voter's unsubscribe token, as the jobs Worker signs it (core changelog-notice.ts). */
async function unsubscribeToken(voterId: string): Promise<string> {
  const raw = Uint8Array.from(atob(localEnv().VOTER_KEY ?? ""), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const sig = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`unsubscribe/${voterId}`)),
  );
  return btoa(String.fromCharCode(...sig))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

test("closing the loop: a post ships ideas, queues their voters' emails, and unsubscribes", async ({
  page,
  context,
  request,
}) => {
  test.slow();
  await signIn(page);
  const slug = await newBoard(page);
  const site = `http://${slug}.localhost:4302`;
  const voterId = await ideaWithVoter(slug, "Dark mode");
  await ideaWithVoter(slug, "Export to CSV");

  // Free: linking works, the emails are for paid plans.
  await page.goto(`${app}/dashboard/projects/${slug}/feedback/changelog/new`, {
    waitUntil: "networkidle",
  });
  const notice = page.getByTestId("shipped-notice");
  await expect(notice).toContainText("Paid plans also email their voters.");
  await expect(notice.getByRole("link", { name: "Upgrade" })).toBeVisible();

  await subscribe(page, "starter");
  await page.reload({ waitUntil: "networkidle" });
  await expect(notice).toContainText("emails their voters 10 minutes later");
  await page.getByLabel("Title").fill("Dark mode is here");
  await page.getByRole("textbox", { name: "Post" }).fill("Switch it on in Settings.");
  // Ideas are found by searching the board; the post lists only the ones picked.
  const ideas = page.getByRole("list", { name: "Ideas in this post" });
  await page.getByRole("button", { name: "Add idea" }).click();
  const finder = page.getByRole("dialog", { name: "Add ideas" });
  await expect(finder.getByRole("checkbox")).toHaveCount(2);
  await finder.getByRole("searchbox", { name: "Find an idea" }).fill("dark");
  await expect(finder.getByRole("checkbox")).toHaveCount(1);
  await finder.getByRole("checkbox", { name: /Dark mode/ }).click();
  await page.keyboard.press("Escape");
  await expect(finder).toBeHidden();
  await expect(ideas.getByRole("listitem")).toHaveCount(1);
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/feedback\/changelog\/[0-9a-f-]{36}\?saved=1$/);
  await expect(notice).toContainText("That is 1 voter now.");
  await expect(ideas.getByText("Dark mode")).toBeVisible();

  // Published: the idea is Shipped, and the email waits 10 minutes.
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByTestId("post-status")).toHaveText("Published");
  await expect(notice).toContainText(/Emails 1 voter at \d\d:\d\d\. Unpublish before then/);
  const jobs = await query(
    `select o.id from outbox o join project p on p.workspace_id = o.workspace_id
     where p.slug = $1 and o.topic = 'changelog.notify'`,
    [slug],
  );
  expect(jobs).toHaveLength(1);

  // Visitors: the post lists what it shipped, and the idea says where.
  const visitor = await context.newPage();
  await visitor.setViewportSize(PHONE);
  await visitor.goto(`${site}/changelog/dark-mode-is-here`);
  const shipped = visitor.getByRole("region", { name: "Shipped in this post" });
  await expect(shipped.getByRole("listitem")).toHaveText("Dark mode · 1 vote");
  await shipped.getByRole("link", { name: "Dark mode" }).click();
  await expect(visitor.getByRole("heading", { name: "Dark mode", level: 1 })).toBeVisible();
  await expect(visitor.getByText("Shipped", { exact: true })).toBeVisible();
  await visitor.getByRole("link", { name: "Dark mode is here" }).click();
  await expect(visitor).toHaveURL(`${site}/changelog/dark-mode-is-here`);

  // The email's link asks first; a wrong token is refused.
  const token = await unsubscribeToken(voterId);
  // A first character the real token doesn't have ("x" alone matched 1 in 64 tokens).
  const wrong = `${token.startsWith("x") ? "y" : "x"}${token.slice(1)}`;
  await visitor.goto(`${site}/feedback/unsubscribe?v=${voterId}&t=${wrong}`);
  await expect(visitor.getByRole("heading", { name: "This link isn't valid" })).toBeVisible();
  await visitor.goto(`${site}/feedback/unsubscribe?v=${voterId}&t=${token}`);
  await expect(visitor.getByRole("heading", { name: "Stop emails from Acme?" })).toBeVisible();
  const [before] = await query<{ at: Date | null }>(
    "select unsubscribed_at as at from voter where id = $1",
    [voterId],
  );
  expect(before?.at).toBeNull();
  await visitor.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(visitor.getByRole("heading", { name: "You're unsubscribed" })).toBeVisible();
  const [after] = await query<{ at: Date | null }>(
    "select unsubscribed_at as at from voter where id = $1",
    [voterId],
  );
  expect(after?.at).toBeInstanceOf(Date);
  await page.reload();
  await expect(notice).toContainText("No one to email");

  // A mail client's one-click post (no Origin) works too, and a bad one is refused.
  const confirm = `${site}/feedback/unsubscribe/confirm?v=${voterId}&t=${token}`;
  const oneClick = await request.post(confirm, { form: { "List-Unsubscribe": "One-Click" } });
  expect(oneClick.status()).toBe(200);
  const bad = await request.post(`${confirm}x`, { form: { "List-Unsubscribe": "One-Click" } });
  expect(bad.status()).toBe(404);
});
