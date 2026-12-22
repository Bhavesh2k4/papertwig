import { expect, type Page, test } from "@playwright/test";
import { openNewProject, PHONE, projectAddress, projectName, signIn } from "./form-helpers";
import { app } from "./sign-in-helpers";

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
  await expect(page.getByText("Nothing waiting.")).toBeVisible();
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
  await expect(page.getByRole("heading", { name: "New post" })).toBeVisible();
  await page.getByLabel("Title").fill("Dark mode is here");
  await expect(page.getByText("/changelog/dark-mode-is-here", { exact: false })).toBeVisible();
  await page.getByRole("checkbox", { name: "New" }).click();
  await page.getByRole("textbox", { name: "Post" }).fill(BODY);
  await page.getByRole("tab", { name: "Preview" }).click();
  const preview = page.getByTestId("post-preview");
  await expect(preview.getByRole("heading", { name: "What changed", level: 2 })).toBeVisible();
  await expect(preview.locator("strong")).toHaveText("dark mode");
  await expect(preview.locator("script, [onerror]")).toHaveCount(0);
  await page.getByRole("tab", { name: "Write" }).click();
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
  await page.getByLabel("Address").fill("dark-mode");
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByTestId("post-status")).toHaveText("Published");
  await expect(page.getByText("Fixed once published, so links keep working.")).toBeVisible();
  await expect(page.getByLabel("Address")).toHaveCount(0);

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
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await visitor.reload();
  await expect(
    visitor.getByRole("heading", { name: "Dark mode, finally", level: 1 }),
  ).toBeVisible();

  // Unpublished: gone, and back in the list as a draft.
  await page.getByRole("button", { name: "Unpublish" }).click();
  await expect(page.getByTestId("post-status")).toHaveText("Draft");
  expect((await visitor.goto(`${site}/changelog/dark-mode`))?.status()).toBe(404);
  await page.goto(`${feedback}?tab=changelog`);
  const list = page.getByTestId("owner-posts");
  await expect(list.getByRole("link", { name: "Dark mode, finally" })).toBeVisible();
  await expect(list.getByText("Draft")).toBeVisible();

  // Deleted, after a second click.
  await page.goto(editor, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Delete…" }).click();
  await page
    .getByRole("form", { name: "Confirm the delete" })
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(page).toHaveURL(`${feedback}?tab=changelog`);
  await expect(page.getByText("No posts yet.")).toBeVisible();
});
