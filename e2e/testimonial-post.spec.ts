import { expect, test } from "@playwright/test";
import {
  closeAdd,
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

// Phase 8 slice 6: the owner adds social posts by hand. The permission tick is needed and a
// link off the platform's own host is refused; a post waits for approval with its
// platform's mark (none for LinkedIn), the date posted and a link back. The browser never
// requests the platforms.
//
// Phase 10: a Bluesky or X post is filled in instead of typed, and has the Verified mark. A
// wall shows X's own card for one on X. No test reaches either: the app's two answers and X's
// frame are stand-ins here, and what the server does with theirs is tested in
// apps/app/lib/testimonial-read-post.test.ts.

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
  await page.route("**/api/posts/read", (route) =>
    route.fulfill({ json: { ok: false, problem: "unavailable" } }),
  );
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

  // X isn't answering, so its post is typed in too. With a handle it shows X's mark; the same link again is refused.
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

test("a Bluesky post is filled in, and Verified on the list and the wall until it goes", async ({
  page,
}) => {
  await signIn(page);
  const slug = `e2e-${crypto.randomUUID().slice(0, 8)}`;
  await page.goto(`${app}/dashboard/projects`);
  await openNewProject(page);
  await projectName(page).fill("Acme");
  await projectAddress(page).fill(slug);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/projects/${slug}`);
  await page.goto(`${app}/dashboard/projects/${slug}/testimonials`, { waitUntil: "networkidle" });

  const words = "Papertwig saved me a week.";
  let answer: object = { ok: false, problem: "unavailable" };
  const asked: unknown[] = [];
  await page.route("**/api/posts/read", async (route) => {
    asked.push(route.request().postDataJSON());
    await route.fulfill({ json: answer });
  });
  let sent = "";
  await page.route("**/testimonials/post", async (route) => {
    sent = route.request().postData() ?? "";
    await route.fulfill({ status: 201, json: { ok: true } });
  });

  await openAdd(page, "From a social post");
  const add = page.getByRole("form", { name: "Add a post" });
  const link = add.getByLabel("Link to the post");
  const typed = add.getByLabel("Their words, as posted");
  // Only the link is asked for until there is one.
  await expect(typed).toHaveCount(0);
  await link.fill("https://bsky.app/profile/ada.example/post/3kabc?ref=share");
  // Bluesky is down: type it in, or try again.
  await expect(add.getByText(/Bluesky isn’t answering right now/)).toBeVisible();
  await expect(typed).toBeVisible();
  answer = {
    ok: true,
    post: {
      platform: "bluesky",
      text: words,
      name: "Ada Lovelace",
      handle: "@ada.example",
      postedOn: "2026-12-20",
      photo: null,
    },
  };
  await add.getByRole("button", { name: "Try again" }).click();
  const post = add.getByRole("figure", { name: "The post" });
  await expect(post.getByText(words)).toBeVisible();
  await expect(post.getByText("Verified")).toBeVisible();
  // Nothing of it can be typed over.
  await expect(typed).toHaveCount(0);
  await expect(post.getByRole("textbox")).toHaveCount(0);
  expect(asked.at(-1)).toEqual({ link: "https://bsky.app/profile/ada.example/post/3kabc" });
  await add.getByRole("button", { name: "Add post" }).click();
  await expect(add.getByText(/^Tick the box to confirm/)).toBeVisible();
  await add.getByRole("checkbox", { name: /^I have permission to show this post/ }).check();
  await add.getByRole("button", { name: "Add post" }).click();
  await expect(add.getByText("Added. It waits for your approval with the others.")).toBeVisible();
  // The browser sends the link and the tick, not the words.
  expect(sent).toContain('name="filled"');
  expect(sent).not.toContain(words);
  // One that isn't there can't be typed in.
  answer = { ok: false, problem: "not_found" };
  await link.fill("https://bsky.app/profile/ada.example/post/3kgone");
  await expect(add.getByText("We can’t find this post on Bluesky. Check the link.")).toBeVisible();
  await expect(typed).toHaveCount(0);
  await closeAdd(page);

  // As the server stores a read post; approved, on a wall.
  const id = crypto.randomUUID();
  await query(
    `insert into testimonial (id, workspace_id, project_id, text, author_name, author_handle,
       source, platform, post_url, posted_on, post_version, post_checked_at, status, consent_at,
       consent_by)
     select $2, workspace_id, id, $3, 'Ada Lovelace', '@ada.example', 'social', 'bluesky',
       'https://bsky.app/profile/did:plc:ada/post/3kabc', '2026-12-20', 'bafy1', now(),
       'approved', now(), 'test' from project where slug = $1`,
    [slug, id, words],
  );
  await newWall(page, slug, "Customers");
  const wall = `http://${slug}.localhost:4302/testimonials/customers`;
  await page.goto(wall);
  const card = page.getByTestId("wall-card");
  await expect(card.getByText("Verified")).toBeVisible();
  await expect(card.getByText("@ada.example", { exact: true })).toBeVisible();
  await expect(card.getByRole("link", { name: /View on Bluesky/ })).toBeVisible();

  const approved = `${app}/dashboard/projects/${slug}/testimonials?show=approved`;
  const item = page.getByTestId("owner-testimonials").getByRole("listitem").first();
  await page.goto(approved);
  await expect(item.getByText("Verified")).toBeVisible();
  // The daily check found it deleted.
  await query(`update testimonial set post_gone = 'deleted' where id = $1`, [id]);
  await page.reload();
  await expect(item.getByText("No longer on Bluesky, so it’s on no wall.")).toBeVisible();
  await expect(item.getByText("Verified")).toHaveCount(0);
});

test("a wall shows X's own card for a post on X, and ours when X can't be reached", async ({
  page,
  context,
}) => {
  await signIn(page);
  const slug = `e2e-${crypto.randomUUID().slice(0, 8)}`;
  await page.goto(`${app}/dashboard/projects`);
  await openNewProject(page);
  await projectName(page).fill("Acme");
  await projectAddress(page).fill(slug);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/projects/${slug}`);

  // X's frame: it says how tall it is, as X's does, but nothing for the post that is gone.
  const asked: URL[] = [];
  await context.route("https://platform.twitter.com/**", async (route) => {
    const url = new URL(route.request().url());
    asked.push(url);
    const gone = url.searchParams.get("id") === "404";
    const message = {
      "twttr.embed": {
        method: gone ? "twttr.private.no_results" : "twttr.private.resize",
        params: [gone ? {} : { width: 347, height: 321 }],
      },
    };
    await route.fulfill({
      contentType: "text/html",
      body: `<p>X's card</p><script>parent.postMessage(${JSON.stringify(message)}, "*")</script>`,
    });
  });

  await page.goto(`${app}/dashboard/projects/${slug}/testimonials`, { waitUntil: "networkidle" });
  await page.route("**/api/posts/read", (route) =>
    route.fulfill({
      json: {
        ok: true,
        post: {
          platform: "x",
          text: "Papertwig saved me a…",
          name: "Ada Lovelace",
          handle: "@ada",
          postedOn: "2026-12-20",
          photo: null,
        },
      },
    }),
  );
  await openAdd(page, "From a social post");
  const add = page.getByRole("form", { name: "Add a post" });
  await add.getByLabel("Link to the post").fill("https://x.com/ada/status/123?s=20");
  const post = add.getByRole("figure", { name: "The post" });
  await expect(post.getByText("Verified")).toBeVisible();
  await expect(post.getByText("Your walls show X’s own card, with their photo.")).toBeVisible();
  await closeAdd(page);

  await query(
    `insert into testimonial (id, workspace_id, project_id, text, author_name, author_handle,
       source, platform, post_url, posted_on, status, consent_at, consent_by)
     select gen_random_uuid(), workspace_id, id, x.name || ' says hi.', x.name, x.handle, 'social',
       'x', x.link, '2026-12-20', 'approved', now(), 'test'
     from project, (values ('Ada', '@ada', 'https://x.com/ada/status/123'),
       ('Grace', '@grace', 'https://x.com/grace/status/404')) x (name, handle, link)
     where slug = $1`,
    [slug],
  );
  await newWall(page, slug, "Customers");
  const url = `http://${slug}.localhost:4302/testimonials/customers`;
  await page.goto(url);
  const card = page.getByTitle("Ada's post on X");
  await expect(card).toHaveCSS("height", "321px");
  await expect(card.contentFrame().getByText("X's card")).toBeVisible();
  await expect(page.getByText("Ada says hi.")).toHaveCount(0);
  // The post X no longer has keeps our card and its link.
  await expect(page.getByTestId("wall-card")).toHaveCount(1);
  await expect(page.getByText("Grace says hi.")).toBeVisible();
  expect(asked.every((u) => u.searchParams.get("dnt") === "true")).toBe(true);
  expect(asked.at(-1)?.searchParams.get("theme")).toBe("light");

  // A visitor whose browser blocks X sees our cards.
  const visitor = await context.newPage();
  await visitor.route("https://platform.twitter.com/**", (route) => route.abort());
  await visitor.goto(url, { waitUntil: "networkidle" });
  await expect(visitor.getByTestId("wall-card")).toHaveCount(2);
  await expect(visitor.getByText("Ada says hi.")).toBeVisible();
  await expect(visitor.getByRole("link", { name: /View on X/ })).toHaveCount(2);
});
