import { expect, test } from "@playwright/test";
import {
  closeAdd,
  openAdd,
  openNewProject,
  PHONE,
  projectAddress,
  projectName,
  query,
  signIn,
} from "./form-helpers";
import { app } from "./sign-in-helpers";

// Phase 8 slice 6: the owner adds social posts by hand. The permission tick is needed and a
// link off the platform's own host is refused; a post waits for approval with its
// platform's mark (none for LinkedIn), the date posted and a link back. Nothing, in the
// browser or the server, requests the platforms.

// A real 8x8 JPEG (as testimonials.spec.ts).
const JPEG = Buffer.from(
  "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAAIAAgBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
  "base64",
);

const PLATFORM_HOSTS =
  /(^|\.)(x|twitter|linkedin|reddit|threads|producthunt)\.(com|net)$|bsky\.app$/;

test("the owner adds social posts by hand, each with their permission", async ({ page }) => {
  // The page must never reach a platform: a post is only linked.
  const reached: string[] = [];
  page.on("request", (r) => {
    if (PLATFORM_HOSTS.test(new URL(r.url()).hostname)) reached.push(r.url());
  });
  await signIn(page);
  const slug = `e2e-${crypto.randomUUID().slice(0, 8)}`;
  await page.goto(`${app}/dashboard/projects`);
  await openNewProject(page);
  await projectName(page).fill("Acme");
  await projectAddress(page).fill(slug);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/projects/${slug}`);
  await page.setViewportSize(PHONE);
  await page.goto(`${app}/dashboard/projects/${slug}/testimonials`, { waitUntil: "networkidle" });

  await openAdd(page, "From a social post");
  const add = page.getByRole("form", { name: "Add a post" });
  const link = add.getByLabel("Link to the post");
  // A lookalike host is refused as it is typed and when sent.
  await link.fill("https://linkedin.com.example.net/posts/ada_activity-1");
  await expect(
    add.getByText("From X, LinkedIn, Reddit, Bluesky, Threads or Product Hunt.", { exact: false }),
  ).toBeVisible();
  await link.fill("https://www.linkedin.com/posts/ada_activity-1?utm_source=share");
  await expect(add.getByText("A post on LinkedIn")).toBeVisible();
  await add.getByLabel("Their words, as posted").fill("Papertwig saved me a week.");
  await add.getByLabel("Their name", { exact: true }).fill("Ada Lovelace");
  await add.getByLabel("Date posted").fill("2026-12-01");
  await add
    .getByLabel(/^Their photo/)
    .setInputFiles({ name: "ada.jpg", mimeType: "image/jpeg", buffer: JPEG });
  await add.getByRole("button", { name: "Add post" }).click();
  await expect(
    add.getByText("Tick the box to confirm you have permission to show this post."),
  ).toBeVisible();
  const rows = () =>
    query<{
      source: string;
      status: string;
      rating: number | null;
      platform: string;
      post_url: string;
      posted_on: string;
      author_handle: string | null;
      avatar_type: string | null;
      by: boolean;
    }>(
      `select t.source, t.status, t.rating, t.platform, t.post_url, t.posted_on::text,
              t.author_handle, t.avatar_type, t.consent_by is not null as by
         from testimonial t join project p on p.id = t.project_id
        where p.slug = $1 order by t.created_at`,
      [slug],
    );
  expect(await rows()).toEqual([]);
  await add.getByRole("checkbox", { name: /^I have permission to show this post/ }).check();
  await add.getByRole("button", { name: "Add post" }).click();
  await expect(add.getByText("Added. It waits for your approval with the others.")).toBeVisible();

  await closeAdd(page);

  // In the list: no stars, no LinkedIn logo, the date posted and a link back.
  const list = page.getByTestId("owner-testimonials");
  const item = list.getByRole("listitem").filter({ hasText: "Ada Lovelace" });
  await expect(item.getByText(/^1 Dec/)).toBeVisible();
  await expect(item.getByRole("img", { name: /of 5 stars/ })).toHaveCount(0);
  await expect(item.locator("svg[data-platform]")).toHaveCount(0);
  const back = item.getByRole("link", { name: /View on LinkedIn/ });
  await expect(back).toHaveAttribute("href", "https://www.linkedin.com/posts/ada_activity-1");
  await expect(back).toHaveAttribute("rel", "nofollow noopener noreferrer ugc");
  await expect(back).toHaveAttribute("target", "_blank");

  // An X post with a handle shows X's mark; the same link again is refused.
  const xPost = async () => {
    await link.fill("https://x.com/grace/status/123?s=20");
    await expect(add.getByText("A post on X")).toBeVisible();
    await add.getByLabel("Their words, as posted").fill("Best form tool I have used.");
    await add.getByLabel("Their name", { exact: true }).fill("Grace Hopper");
    await add.getByLabel(/^Their handle/).fill("@grace");
    await add.getByLabel("Date posted").fill("2026-12-02");
    await add.getByRole("checkbox", { name: /^I have permission to show this post/ }).check();
    await add.getByRole("button", { name: "Add post" }).click();
  };
  await openAdd(page, "From a social post");
  await xPost();
  await expect(add.getByText("Added. It waits for your approval with the others.")).toBeVisible();
  await closeAdd(page);
  const grace = list.getByRole("listitem").filter({ hasText: "Grace Hopper" });
  await expect(grace.getByText("@grace")).toBeVisible();
  await expect(grace.locator('svg[data-platform="x"]')).toHaveCount(1);
  await openAdd(page, "From a social post");
  await xPost();
  await expect(
    add.getByText("This post is in this project's testimonials already.").first(),
  ).toBeVisible();

  expect(await rows()).toEqual([
    {
      source: "social",
      status: "pending",
      rating: null,
      platform: "linkedin",
      post_url: "https://www.linkedin.com/posts/ada_activity-1",
      posted_on: "2026-12-01",
      author_handle: null,
      avatar_type: "image/jpeg",
      by: true,
    },
    {
      source: "social",
      status: "pending",
      rating: null,
      platform: "x",
      post_url: "https://x.com/grace/status/123",
      posted_on: "2026-12-02",
      author_handle: "@grace",
      avatar_type: null,
      by: true,
    },
  ]);
  expect(reached).toEqual([]);
});
