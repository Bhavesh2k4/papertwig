import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import {
  humanChecked,
  openNewProject,
  openWith,
  PHONE,
  projectAddress,
  projectName,
  query,
  signIn,
} from "./form-helpers";
import { app, sealedLinkFor, uniqueEmail, uniqueIp } from "./sign-in-helpers";

// Phase 7 slice 1a: Acorn Feedback's board. The owner opens it and adds a category; a
// visitor suggests an idea (Turnstile's always-pass test keys, as for forms); it waits for
// approval, then shows once approved, never with an email; declined or closed, it's gone.
// Slice 1b: a vote waits for its emailed link; that browser then votes in one click.
// Slice 2: sort, search, similar ideas while writing one, duplicates in the queue.
// Slice 3: the owner's reply, an idea of their own, who voted, and merging duplicates.
// Slice 4: each idea's page, comments confirmed by email, a merged idea's link going on.
// Slice 4b: a visitor reports a comment; the owner hides, shows and deletes it.
// Slice 5: statuses and the roadmap; shipped ideas leave the Ideas tab and take no votes.
// No jobs Worker runs here, so the board has no KV copy and the pages Worker reads it from
// Postgres each time (lib/board.ts), as on a first view.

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

/** The board as a visitor on their own address sees it, once hydrated. */
async function visitBoard(context: BrowserContext, url: string): Promise<Page> {
  const visitor = await context.newPage();
  const ip = uniqueIp();
  await visitor.route(`${new URL(url).origin}/**`, (route) =>
    route.continue({ headers: { ...route.request().headers(), "cf-connecting-ip": ip } }),
  );
  await visitor.setViewportSize(PHONE);
  await visitor.goto(url, { waitUntil: "networkidle" });
  return visitor;
}

test("the owner opens a board; an idea waits for approval, then shows without its email", async ({
  page,
  context,
}) => {
  test.slow();
  await signIn(page);
  const slug = await newProject(page);
  const feedback = `${app}/dashboard/projects/${slug}/feedback`;
  const board = `http://${slug}.localhost:4302/feedback`;

  // Before it is opened, the board's page is not found.
  const before = await context.newPage();
  expect((await before.goto(board))?.status()).toBe(404);
  await before.close();

  await page.goto(feedback, { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "No feedback board yet" })).toBeVisible();
  await page.getByRole("button", { name: "Open feedback board" }).click();
  await expect(page.getByText("No ideas on the board yet.")).toBeVisible();

  await page
    .getByRole("navigation", { name: "Feedback sections" })
    .getByRole("link", { name: "Settings" })
    .click();
  // Tags: added, renamed where they stand, and removed at once while no idea has one.
  const tags = page.getByRole("list", { name: "Tags" });
  for (const name of ["Integration", "Spare"]) {
    await tags.getByLabel("New tag").fill(name);
    await tags.getByRole("button", { name: "Add tag" }).click();
    await expect(tags.getByLabel(`Name of tag ${name}`)).toHaveValue(name);
    await expect(tags.getByLabel("New tag")).toHaveValue("");
  }
  await tags.getByLabel("Name of tag Integration").fill("Spare");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "already a tag" })).toBeVisible();
  await expect(tags.getByLabel("Name of tag Integration")).toHaveValue("Integration");
  await tags.getByLabel("Name of tag Integration").fill("Integrations");
  await page.keyboard.press("Enter");
  await expect(tags.getByLabel("Name of tag Integrations")).toHaveValue("Integrations");
  await tags.getByRole("button", { name: "Remove Spare" }).click();
  await expect(tags.getByLabel("Name of tag Spare")).toHaveCount(0);

  // A visitor on a phone suggests an idea.
  const visitor = await visitBoard(context, board);
  await expect(visitor.getByRole("heading", { name: "Feedback" })).toBeVisible();
  await expect(visitor.getByText("No ideas yet.")).toBeVisible();
  const form = visitor.getByTestId("idea-form");
  await openWith(visitor.getByRole("button", { name: "Suggest an idea" }), form);
  await form.getByLabel("Title").fill("Zapier integration");
  await form.getByLabel(/^Details/).fill("To send ideas to Slack.");
  await form.getByLabel(/^Tag/).selectOption({ label: "Integrations" });
  await form.getByLabel("Email").fill("visitor@example.com");
  await humanChecked(visitor);
  await form.getByRole("button", { name: "Send idea" }).click();
  await expect(visitor.getByText("Thanks! Your idea is in.")).toBeVisible();
  const width = await visitor.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(PHONE.width);

  const rows = await query<{ status: string }>(
    "select i.status from idea i join board b on b.id = i.board_id join project p on p.id = b.project_id where p.slug = $1",
    [slug],
  );
  expect(rows).toEqual([{ status: "pending" }]);
  // Waiting for approval: never on the board.
  await visitor.reload();
  await expect(visitor.getByText("No ideas yet.")).toBeVisible();

  // The owner sees it with its address, and approves it.
  await page.goto(`${feedback}?show=pending`);
  const waiting = page.getByTestId("owner-ideas");
  await expect(waiting.getByRole("heading", { name: "Zapier integration" })).toBeVisible();
  await expect(waiting.getByText("visitor@example.com", { exact: false })).toBeVisible();
  await waiting.getByRole("button", { name: "Approve Zapier integration" }).click();
  await expect(page.getByText("Nothing waiting.")).toBeVisible();

  await visitor.reload();
  const list = visitor.getByTestId("idea-list");
  await expect(list.getByRole("heading", { name: "Zapier integration" })).toBeVisible();
  await expect(visitor.getByText("visitor@example.com")).toHaveCount(0);
  // One tag: in the address, so a link to it opens the same list.
  const tag = visitor.getByLabel("Tag");
  await visitor.reload({ waitUntil: "networkidle" });
  await tag.selectOption({ label: "Integrations" });
  await expect(visitor).toHaveURL(/\?category=/);
  await visitor.reload();
  await expect(tag.locator("option:checked")).toHaveText("Integrations");
  await list.getByRole("link", { name: "Zapier integration", exact: true }).click();
  await expect(visitor.getByRole("heading", { name: "Zapier integration" })).toBeVisible();
  await expect(visitor.getByText("Someone")).toBeVisible();
  await expect(visitor.getByText("visitor@example.com")).toHaveCount(0);

  // Declined: off the board.
  await page.goto(`${feedback}`);
  await page.getByRole("button", { name: "Move Zapier integration" }).click();
  await page.getByRole("menuitem", { name: "Decline" }).click();
  await expect(page.getByText("No ideas on the board yet.")).toBeVisible();
  await visitor.goto(board);
  await expect(visitor.getByText("No ideas yet.")).toBeVisible();

  // Closed: the board's page is not found, and it takes no ideas.
  // The switches save when pressed; without new ideas the board stays, without its form.
  await page.goto(`${feedback}?tab=collect`, { waitUntil: "networkidle" });
  await page.getByRole("switch", { name: "New ideas" }).click();
  await expect(page.getByTestId("preview-board")).not.toContainText("Suggest an idea");
  await expect(page.getByRole("switch", { name: "New ideas" })).toBeEnabled();
  await visitor.reload({ waitUntil: "networkidle" });
  await expect(visitor.getByRole("button", { name: "Suggest an idea" })).toHaveCount(0);
  await page.getByRole("switch", { name: "Board" }).click();
  await expect(page.getByText("Off: the board’s page is not found.")).toBeVisible();
  await expect(page.getByRole("switch", { name: "Board" })).toBeEnabled();
  await page.goto(feedback);
  await expect(page.getByText("The board is closed")).toBeVisible();
  await visitor.goto(board);
  await expect(visitor.getByRole("heading", { name: "Page not found" })).toBeVisible();
  const refused = await visitor.request.post(`http://${slug}.localhost:4302/feedback/submit`, {
    data: { title: "Another", email: "visitor@example.com", turnstileToken: "x" },
    headers: { origin: `http://${slug}.localhost:4302` },
  });
  expect([403, 404]).toContain(refused.status());
});

test("a vote counts once its emailed link is opened; that browser then votes in one click", async ({
  page,
  context,
}) => {
  test.slow();
  await signIn(page);
  const slug = await newProject(page);
  const feedback = `${app}/dashboard/projects/${slug}/feedback`;
  const board = `http://${slug}.localhost:4302/feedback`;
  await page.goto(feedback, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Open feedback board" }).click();
  await expect(page.getByText("No ideas on the board yet.")).toBeVisible();
  await query(
    `insert into idea (id, workspace_id, board_id, title, status)
     select gen_random_uuid(), b.workspace_id, b.id, 'Dark mode', 'open'
     from board b join project p on p.id = b.project_id where p.slug = $1`,
    [slug],
  );
  const votes = () =>
    query<{ confirmed: boolean }>(
      `select v.confirmed_at is not null as confirmed from vote v
       join idea i on i.id = v.idea_id join board b on b.id = i.board_id
       join project p on p.id = b.project_id where p.slug = $1`,
      [slug],
    );

  // Not remembered: the vote asks for an email and waits for the link.
  const visitor = await visitBoard(context, board);
  const button = visitor.getByTestId("vote-button");
  await expect(button).toHaveAccessibleName("Vote for Dark mode, 0 votes");
  await button.click();
  const asking = visitor.getByTestId("vote-email-form");
  await expect(asking).toBeVisible();
  const email = uniqueEmail("voter");
  await asking.getByLabel("Your email, to confirm your vote").fill(email);
  await humanChecked(visitor);
  await asking.getByRole("button", { name: "Send link" }).click();
  await expect(visitor.getByText("Check your email and open the link")).toBeVisible();
  expect(await votes()).toEqual([{ confirmed: false }]);
  const width = await visitor.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(PHONE.width);

  // The emailed link, opened in this browser: the vote counts and the browser is remembered.
  const link = await sealedLinkFor("board.verify_email", email);
  expect(new URL(link).origin).toBe(new URL(board).origin);
  await visitor.goto(link);
  await expect(visitor).toHaveURL(`${board}?voted=1`);
  await expect(visitor.getByText("Thanks, your vote is confirmed.")).toBeVisible();
  expect(await votes()).toEqual([{ confirmed: true }]);
  await expect(button).toHaveAccessibleName("Voted for Dark mode, 1 vote");
  await expect(button).toHaveAttribute("aria-pressed", "true");

  // Opened again, the same link still says so; it never asks for a new email.
  await visitor.goto(link);
  await expect(visitor).toHaveURL(`${board}?voted=1`);
  expect(await votes()).toEqual([{ confirmed: true }]);

  // Remembered: taken back and given again in one click each, no email.
  await visitor.goto(board, { waitUntil: "networkidle" });
  await button.click();
  await expect(button).toHaveAccessibleName("Vote for Dark mode, 0 votes");
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await expect.poll(votes).toEqual([]);
  await button.click();
  await expect(button).toHaveAccessibleName("Voted for Dark mode, 1 vote");
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await expect(asking).toHaveCount(0);
  await expect.poll(votes).toEqual([{ confirmed: true }]);

  // The owner sees the count, never who voted.
  await page.goto(`${feedback}`);
  await expect(page.getByTestId("idea-votes")).toHaveText("1 vote");
});

test("ideas sort by top, new and trending; search; similar ideas and likely duplicates", async ({
  page,
  context,
}) => {
  test.slow();
  await signIn(page);
  const slug = await newProject(page);
  const feedback = `${app}/dashboard/projects/${slug}/feedback`;
  const board = `http://${slug}.localhost:4302/feedback`;
  await page.goto(feedback, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Open feedback board" }).click();
  await expect(page.getByText("No ideas on the board yet.")).toBeVisible();

  // Zapier: oldest, 2 votes (one this week). Export: 1 vote, 10 days ago. Dark mode: newest.
  const ideas: [string, string, string][] = [
    ["Zapier integration", "open", "30 days"],
    ["Export to CSV", "open", "20 days"],
    ["Dark mode", "open", "1 day"],
    ["Dark mode please", "pending", "1 hour"],
  ];
  for (const [title, status, age] of ideas) {
    await query(
      `insert into idea (id, workspace_id, board_id, title, status, created_at)
       select gen_random_uuid(), b.workspace_id, b.id, $2, $3, now() - $4::interval
       from board b join project p on p.id = b.project_id where p.slug = $1`,
      [slug, title, status, age],
    );
  }
  const votes: [string, string][] = [
    ["Zapier integration", "1 day"],
    ["Zapier integration", "20 days"],
    ["Export to CSV", "10 days"],
  ];
  for (const [n, [title, age]] of votes.entries()) {
    await query(
      `with v as (
         insert into voter (id, workspace_id, project_id, email_normalised, email_canonical, confirmed_at)
         select gen_random_uuid(), b.workspace_id, b.project_id, $2, $2, now()
         from board b join project p on p.id = b.project_id where p.slug = $1
         returning id, workspace_id)
       insert into vote (workspace_id, idea_id, voter_id, confirmed_at)
       select v.workspace_id, i.id, v.id, now() - $4::interval from v
       join idea i on i.workspace_id = v.workspace_id and i.title = $3`,
      [slug, `sorter${n}@example.test`, title, age],
    );
  }

  const visitor = await visitBoard(context, board);
  const list = visitor.getByTestId("idea-list");
  const titles = () => list.getByRole("heading", { level: 3 }).allTextContents();
  // Top is the default; the pending idea is never shown.
  await expect.poll(titles).toEqual(["Zapier integration", "Export to CSV", "Dark mode"]);
  const sort = visitor.getByLabel("Sort");
  await sort.selectOption("New");
  await expect(visitor).toHaveURL(`${board}?sort=new`);
  await expect.poll(titles).toEqual(["Dark mode", "Export to CSV", "Zapier integration"]);
  // From the address, and still so after an idea's page and Back.
  await visitor.goto(`${board}?sort=trending`, { waitUntil: "networkidle" });
  await expect.poll(titles).toEqual(["Zapier integration", "Export to CSV", "Dark mode"]);
  await sort.selectOption("New");
  await list.getByRole("link", { name: "Dark mode", exact: true }).click();
  await expect(visitor.getByRole("heading", { name: "Dark mode", level: 1 })).toBeVisible();
  await visitor.goBack({ waitUntil: "networkidle" });
  await expect(sort).toHaveValue("new");
  await expect.poll(titles).toEqual(["Dark mode", "Export to CSV", "Zapier integration"]);
  await sort.selectOption("Top");
  await expect(visitor).toHaveURL(board);

  // Search in the page: a typo still finds it; nothing matching says so.
  const search = visitor.getByTestId("idea-search");
  await search.fill("zappier");
  await expect.poll(titles).toEqual(["Zapier integration"]);
  await search.fill("kubernetes");
  await expect(visitor.getByText("No ideas match your search.")).toBeVisible();
  await search.fill("");
  await expect.poll(titles).toHaveLength(3);

  // Writing an idea like one on the board shows it, with its Vote button.
  const form = visitor.getByTestId("idea-form");
  await openWith(visitor.getByRole("button", { name: "Suggest an idea" }), form);
  await form.getByLabel("Title").fill("A dark mode for the app");
  const similar = form.getByTestId("similar-ideas");
  await expect(similar.getByText("Dark mode", { exact: true })).toBeVisible();
  await expect(similar.getByTestId("vote-button")).toHaveCount(1);
  const width = await visitor.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(PHONE.width);

  // The owner's queue shows the waiting idea's likely duplicate.
  await page.goto(`${feedback}?show=pending`);
  await expect(page.getByTestId("likely-duplicate")).toContainText(
    "Looks like Dark mode, 0 votes.",
  );
});

test("the owner replies, adds an idea and merges duplicates, each voter once", async ({
  page,
  context,
}) => {
  test.slow();
  await signIn(page);
  const slug = await newProject(page);
  const feedback = `${app}/dashboard/projects/${slug}/feedback`;
  const board = `http://${slug}.localhost:4302/feedback`;
  await page.goto(feedback, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Open feedback board" }).click();
  await expect(page.getByText("No ideas on the board yet.")).toBeVisible();

  const ideas: [string, string][] = [
    ["Dark mode", "open"],
    ["Night theme", "open"],
    ["Dark mode please", "pending"],
  ];
  for (const [title, status] of ideas) {
    await query(
      `insert into idea (id, workspace_id, board_id, title, status)
       select gen_random_uuid(), b.workspace_id, b.id, $2, $3
       from board b join project p on p.id = b.project_id where p.slug = $1`,
      [slug, title, status],
    );
  }
  // "both" voted for the two duplicates; each has one voter of its own.
  const votes: [string, string][] = [
    ["both", "Dark mode"],
    ["both", "Night theme"],
    ["dark", "Dark mode"],
    ["night", "Night theme"],
  ];
  for (const [who, title] of votes) {
    await query(
      `with v as (
         insert into voter (id, workspace_id, project_id, email_normalised, email_canonical, confirmed_at)
         select gen_random_uuid(), b.workspace_id, b.project_id, $2, $2, now()
         from board b join project p on p.id = b.project_id where p.slug = $1
         on conflict (project_id, email_canonical) do update set updated_at = now()
         returning id, workspace_id)
       insert into vote (workspace_id, idea_id, voter_id, confirmed_at)
       select v.workspace_id, i.id, v.id, now() from v
       join idea i on i.workspace_id = v.workspace_id and i.title = $3`,
      [slug, `${who}-${slug}@example.test`, title],
    );
  }

  // The idea's page: who voted, and a reply.
  await page.goto(`${feedback}`);
  await page.getByRole("link", { name: "Dark mode", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Dark mode", level: 2 })).toBeVisible();
  await expect(page.getByTestId("idea-voters").getByRole("listitem")).toHaveCount(2);
  await page.getByLabel("Your reply").fill("Planned for May.");
  await page.getByRole("button", { name: "Reply", exact: true }).click();
  await expect(page.getByTestId("owner-reply")).toContainText("Planned for May.");
  // Nobody can add a vote for someone else.
  await expect(page.getByText(/for a customer/)).toHaveCount(0);
  await expect(page.getByTestId("idea-votes")).toHaveText("2 votes");

  const visitor = await visitBoard(context, board);
  await expect(visitor.getByText("Replied", { exact: true })).toBeVisible();
  await visitor.getByRole("link", { name: "Dark mode", exact: true }).click();
  const reply = visitor.getByTestId("idea-reply");
  await expect(reply).toContainText("Reply from Acme");
  await expect(reply).toContainText("Planned for May.");

  // Merge Night theme into Dark mode: "both" is counted once (2 + 1, not 2 + 2).
  await page.goto(`${feedback}`);
  await page.getByRole("link", { name: "Night theme", exact: true }).click();
  await page.getByRole("button", { name: "Merge", exact: true }).click();
  await page.getByLabel("Merge into which idea?").fill("dark");
  await page.getByRole("button", { name: "Dark mode Open · 2 votes" }).click();
  const ask = page.getByRole("dialog", { name: "Merge into “Dark mode”?" });
  await expect(ask).toContainText("It cannot be undone.");
  await ask.getByRole("button", { name: "Merge", exact: true }).click();
  await expect(page.getByTestId("merged-into")).toContainText("Merged into Dark mode");

  await visitor.goto(board, { waitUntil: "networkidle" });
  const titles = visitor.getByTestId("idea-list").getByRole("heading", { level: 3 });
  await expect(titles).toHaveText(["Dark mode"]);
  await expect(visitor.getByTestId("vote-button")).toHaveAccessibleName(
    "Vote for Dark mode, 3 votes",
  );

  // Under Waiting, the duplicate merges with one button and a confirmation.
  await page.goto(`${feedback}?show=pending`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Merge into Dark mode" }).click();
  await page.getByRole("button", { name: "Merge", exact: true }).click();
  await expect(page.getByText("Nothing waiting.")).toBeVisible();
  await page.goto(`${feedback}?show=declined`);
  await expect(page.getByTestId("merged-into")).toHaveCount(2);
  await expect(page.getByRole("button", { name: /^Approve/ })).toHaveCount(0);

  // The owner's own idea: on the board at once, at no votes, under the project's name.
  await page.goto(`${feedback}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Add an idea" }).click();
  await page.getByLabel("Title").fill("Offline mode");
  await expect(page.getByLabel(/email/i)).toHaveCount(0);
  await page.getByRole("button", { name: "Add idea" }).click();
  await expect(page.getByText("Added to the board.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("ideas-open")).toContainText("Offline mode");
  await visitor.reload({ waitUntil: "networkidle" });
  const own = visitor
    .getByTestId("idea-list")
    .getByRole("listitem")
    .filter({
      has: visitor.getByRole("heading", { name: "Offline mode" }),
    });
  await expect(own.getByTestId("vote-button")).toHaveAccessibleName(
    "Vote for Offline mode, 0 votes",
  );
  await own.getByRole("link", { name: "Offline mode", exact: true }).click();
  await expect(visitor.getByRole("heading", { name: "Offline mode", level: 1 })).toBeVisible();
  await expect(visitor.getByRole("article")).toContainText("Acme");

  // Thirty more voters: a page at a time, and a search by name or email.
  await query(
    `with v as (
       insert into voter (id, workspace_id, project_id, email_normalised, email_canonical, name, confirmed_at)
       select gen_random_uuid(), p.workspace_id, p.id, 'v' || n || '@example.test',
         'v' || n || '@example.test', 'Voter ' || n, now()
       from project p, generate_series(1, 30) n where p.slug = $1
       returning id, workspace_id)
     insert into vote (workspace_id, idea_id, voter_id, confirmed_at)
     select v.workspace_id, i.id, v.id, now() from v
     join idea i on i.workspace_id = v.workspace_id and i.title = 'Offline mode'`,
    [slug],
  );
  await page.goto(`${feedback}`);
  await page.getByRole("link", { name: "Offline mode", exact: true }).click();
  const voters = page.getByTestId("idea-voters").getByRole("listitem");
  await expect(page.getByRole("heading", { name: "30 votes" })).toBeVisible();
  await expect(voters).toHaveCount(10);
  await page.getByRole("link", { name: "Next" }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(voters).toHaveCount(10);
  await page.getByLabel("Find a voter").fill("voter 17");
  await page.getByLabel("Find a voter").press("Enter");
  await expect(voters).toHaveCount(1);
  await expect(voters).toContainText("v17@example.test");
  await page.getByLabel("Find a voter").fill("nobody");
  await page.getByLabel("Find a voter").press("Enter");
  await expect(page.getByText("No one matches “nobody”.")).toBeVisible();
  await page.getByRole("link", { name: "Show everyone" }).click();
  await expect(voters).toHaveCount(10);
  await page.goto(`${feedback}`);

  // The idea's page fits a phone.
  await page.setViewportSize(PHONE);
  await page.getByRole("link", { name: "Dark mode", exact: true }).first().click();
  await expect(page.getByTestId("owner-reply")).toContainText("Planned for May.");
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(PHONE.width);
});

test("an idea's page: a comment waits for its emailed link, then that browser posts in one click", async ({
  page,
  context,
  browser,
}) => {
  test.slow();
  await signIn(page);
  const slug = await newProject(page);
  const feedback = `${app}/dashboard/projects/${slug}/feedback`;
  const board = `http://${slug}.localhost:4302/feedback`;
  await page.goto(feedback, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Open feedback board" }).click();
  await expect(page.getByText("No ideas on the board yet.")).toBeVisible();
  for (const title of ["Dark mode", "Night theme"]) {
    await query(
      `insert into idea (id, workspace_id, board_id, title, status)
       select gen_random_uuid(), b.workspace_id, b.id, $2, 'open'
       from board b join project p on p.id = b.project_id where p.slug = $1`,
      [slug, title],
    );
  }
  const ids = Object.fromEntries(
    (
      await query<{ id: string; title: string }>(
        `select i.id, i.title from idea i join board b on b.id = i.board_id
         join project p on p.id = b.project_id where p.slug = $1`,
        [slug],
      )
    ).map((r) => [r.title, r.id]),
  );
  const shown = () =>
    query<{ confirmed: boolean }>(
      `select c.confirmed_at is not null as confirmed from comment c
       join idea i on i.id = c.idea_id join board b on b.id = i.board_id
       join project p on p.id = b.project_id where p.slug = $1 order by c.created_at`,
      [slug],
    );

  // From the board to the idea's page.
  const visitor = await visitBoard(context, board);
  await visitor.getByRole("link", { name: "Dark mode", exact: true }).click();
  await expect(visitor).toHaveURL(`${board}/${ids["Dark mode"]}`);
  await expect(visitor.getByRole("heading", { name: "Dark mode", level: 1 })).toBeVisible();
  await expect(visitor.getByText("No comments yet.")).toBeVisible();

  // Before the page's script runs the button is off: a click then would reload the page, lose
  // the comment and put it in the address.
  const plain = await browser.newContext({ javaScriptEnabled: false });
  const early = await plain.newPage();
  await early.goto(`${board}/${ids["Dark mode"]}`);
  await expect(early.getByRole("button", { name: "Post comment" })).toBeDisabled();
  await plain.close();

  // Not remembered: the comment asks for an email and waits, shown only to this browser.
  const form = visitor.getByTestId("comment-form");
  await form.getByLabel("Your comment").fill("Yes please, my eyes hurt at night.");
  await form.getByLabel(/^Your name/).fill("Ana");
  await form.getByRole("button", { name: "Post comment" }).click();
  const email = uniqueEmail("commenter");
  await form.getByLabel("Your email, to confirm your comment").fill(email);
  await humanChecked(visitor);
  await form.getByRole("button", { name: "Send link" }).click();
  await expect(
    visitor.getByText("Check your email and open the link to post your comment."),
  ).toBeVisible();
  await expect(visitor.getByTestId("own-comment")).toContainText(
    "Waiting for you to confirm by email",
  );
  expect(await shown()).toEqual([{ confirmed: false }]);
  const stranger = await browser.newContext();
  const other = await visitBoard(stranger, `${board}/${ids["Dark mode"]}`);
  await expect(other.getByText("No comments yet.")).toBeVisible();
  await stranger.close();

  // The emailed link, opened here: posted, back on the idea, and the browser remembered.
  const link = await sealedLinkFor("board.verify_email", email);
  await visitor.goto(link);
  await expect(visitor).toHaveURL(`${board}/${ids["Dark mode"]}?commented=1`);
  await expect(visitor.getByText("Thanks, your comment is posted.")).toBeVisible();
  const list = visitor.getByTestId("comment-list");
  await expect(list).toContainText("Yes please, my eyes hurt at night.");
  await expect(list).toContainText("Ana");
  expect(await shown()).toEqual([{ confirmed: true }]);

  // Remembered: the next comment posts in one click, no email.
  await form.getByLabel("Your comment").fill("Also for the emails.");
  await form.getByRole("button", { name: "Post comment" }).click();
  await expect(
    visitor.getByRole("status").filter({ hasText: "Thanks, your comment is posted." }),
  ).toBeVisible();
  await expect.poll(shown).toEqual([{ confirmed: true }, { confirmed: true }]);
  await visitor.goto(board, { waitUntil: "networkidle" });
  await expect(visitor.getByRole("link", { name: "2 comments on Dark mode" })).toBeVisible();
  const width = await visitor.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(PHONE.width);

  // Merged into Dark mode: Night theme's link goes on; an idea not on the board is not found.
  await page.goto(`${feedback}`);
  await page.getByRole("link", { name: "Night theme", exact: true }).click();
  await page.getByRole("button", { name: "Merge", exact: true }).click();
  await page.getByLabel("Merge into which idea?").fill("dark");
  await page.getByRole("button", { name: "Dark mode Open · 0 votes" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Merge", exact: true }).click();
  await expect(page.getByTestId("merged-into")).toBeVisible();
  await visitor.goto(`${board}/${ids["Night theme"]}`);
  await expect(visitor).toHaveURL(`${board}/${ids["Dark mode"]}`);
  expect((await visitor.goto(`${board}/${crypto.randomUUID()}`))?.status()).toBe(404);
});

test("a reported comment reaches the owner, who hides, shows and deletes it", async ({
  page,
  browser,
}) => {
  test.slow();
  await signIn(page);
  const slug = await newProject(page);
  const feedback = `${app}/dashboard/projects/${slug}/feedback`;
  const board = `http://${slug}.localhost:4302/feedback`;
  await page.goto(feedback, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Open feedback board" }).click();
  await expect(page.getByText("No ideas on the board yet.")).toBeVisible();
  const [made] = await query<{ id: string }>(
    `insert into idea (id, workspace_id, board_id, title, status)
     select gen_random_uuid(), b.workspace_id, b.id, 'Dark mode', 'open'
     from board b join project p on p.id = b.project_id where p.slug = $1 returning id`,
    [slug],
  );
  const ideaId = made?.id ?? "";
  const email = uniqueEmail("rude");
  await query(
    `with v as (
       insert into voter (id, workspace_id, project_id, email_normalised, email_canonical, name, confirmed_at)
       select gen_random_uuid(), b.workspace_id, b.project_id, $2, $2, 'Ana', now()
       from board b join project p on p.id = b.project_id where p.slug = $1
       returning id, workspace_id)
     insert into comment (id, workspace_id, idea_id, voter_id, body, confirmed_at)
     select gen_random_uuid(), v.workspace_id, $3, v.id, 'Buy cheap pills here', now() from v`,
    [slug, email, ideaId],
  );

  // A visitor reports it: thanked, and this browser remembers.
  const stranger = await browser.newContext();
  const visitor = await visitBoard(stranger, `${board}/${ideaId}`);
  const list = visitor.getByTestId("comment-list");
  await expect(list).toContainText("Buy cheap pills here");
  await visitor.getByRole("button", { name: "Report comment from Ana" }).click();
  await expect(visitor.getByRole("status").filter({ hasText: "Reported. Thanks." })).toBeVisible();
  await visitor.reload({ waitUntil: "networkidle" });
  await expect(visitor.getByText("Reported. Thanks.")).toBeVisible();

  // The owner sees it on the list and the idea's page, with the address; hides it.
  await page.goto(`${feedback}`, { waitUntil: "networkidle" });
  await page.getByTestId("idea-reported").click();
  const owned = page.getByTestId("owner-comment");
  await expect(owned).toContainText("Buy cheap pills here");
  await expect(owned).toContainText(email);
  await expect(owned.getByTestId("comment-reports")).toHaveText("1 report");
  await owned.getByRole("button", { name: "Hide" }).click();
  await expect(owned).toContainText("Hidden");
  await visitor.reload({ waitUntil: "networkidle" });
  await expect(visitor.getByText("No comments yet.")).toBeVisible();

  // Shown again, then deleted for good after a second ask.
  await owned.getByRole("button", { name: "Show" }).click();
  await expect(owned.getByRole("button", { name: "Hide" })).toBeVisible();
  await visitor.reload({ waitUntil: "networkidle" });
  await expect(list).toContainText("Buy cheap pills here");
  await owned.getByRole("button", { name: "Delete" }).click();
  await page
    .getByRole("dialog", { name: "Delete this comment?" })
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await expect(page.getByText("No comments yet.")).toBeVisible();
  await page.goto(`${feedback}`, { waitUntil: "networkidle" });
  await expect(page.getByTestId("idea-reported")).toHaveCount(0);
  await visitor.reload({ waitUntil: "networkidle" });
  await expect(visitor.getByText("No comments yet.")).toBeVisible();
  const width = await visitor.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(PHONE.width);
  await stranger.close();
});

test("the roadmap: the owner moves ideas along; shipped ones leave the Ideas tab and votes", async ({
  page,
  context,
}) => {
  test.slow();
  await signIn(page);
  const slug = await newProject(page);
  const feedback = `${app}/dashboard/projects/${slug}/feedback`;
  const site = `http://${slug}.localhost:4302`;
  await page.goto(feedback, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Open feedback board" }).click();
  await expect(page.getByText("No ideas on the board yet.")).toBeVisible();
  for (const title of ["Dark mode", "Export to CSV", "Slack alerts", "Offline use"]) {
    await query(
      `insert into idea (id, workspace_id, board_id, title, status)
       select gen_random_uuid(), b.workspace_id, b.id, $2, 'open'
       from board b join project p on p.id = b.project_id where p.slug = $1`,
      [slug, title],
    );
  }

  // The owner sets each status on the idea's page; the board shows it.
  const statuses = [
    ["Dark mode", "Shipped"],
    ["Export to CSV", "In progress"],
    ["Slack alerts", "Planned"],
  ] as const;
  for (const [title, status] of statuses) {
    await page.goto(`${feedback}`, { waitUntil: "networkidle" });
    await page.getByRole("link", { name: title, exact: true }).click();
    await page.getByRole("button", { name: "Status: Open" }).click();
    await page.getByRole("menuitemradio", { name: status }).click();
    await expect(page.getByRole("status").filter({ hasText: `Saved: ${status}.` })).toBeAttached();
  }
  await page.goto(`${feedback}`, { waitUntil: "networkidle" });
  await expect(page.getByTestId("ideas-open")).toContainText("Offline use");
  await expect(page.getByTestId("ideas-planned")).toContainText("Slack alerts");
  await expect(page.getByTestId("ideas-in_progress")).toContainText("Export to CSV");
  await expect(page.getByTestId("ideas-shipped")).toContainText("Dark mode");

  // The Roadmap tab: three columns, each idea in its own; Open ideas in none.
  const visitor = await visitBoard(context, `${site}/feedback`);
  await visitor.getByRole("link", { name: "Roadmap" }).click();
  await expect(visitor).toHaveURL(`${site}/roadmap`);
  await expect(visitor.getByRole("heading", { name: "Roadmap", level: 1 })).toBeVisible();
  await expect(visitor.getByTestId("roadmap-planned")).toContainText("Slack alerts");
  await expect(visitor.getByTestId("roadmap-in_progress")).toContainText("Export to CSV");
  await expect(visitor.getByTestId("roadmap-shipped")).toContainText("Dark mode");
  await expect(visitor.getByText("Offline use")).toHaveCount(0);
  const width = await visitor.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(PHONE.width);

  // The Ideas tab: badges, and no shipped idea; it still shows as done while writing one.
  await visitor.getByRole("link", { name: "Ideas", exact: true }).click();
  const list = visitor.getByTestId("idea-list");
  await expect(list).toContainText("Slack alerts");
  await expect(list).not.toContainText("Dark mode");
  await expect(list.getByTestId("idea-status")).toHaveText(["Planned", "In progress"], {
    useInnerText: true,
  });
  const form = visitor.getByTestId("idea-form");
  await openWith(visitor.getByRole("button", { name: "Suggest an idea" }), form);
  await form.getByLabel("Title").fill("A dark mode for the app");
  const similar = form.getByTestId("similar-ideas");
  await expect(similar.getByTestId("shipped-votes")).toHaveText("Shipped · 0 votes");
  await expect(similar.getByTestId("vote-button")).toHaveCount(0);

  // A shipped idea's page: its count, no Vote button, comments still open.
  await similar.getByRole("link", { name: "Dark mode" }).click();
  await expect(visitor.getByTestId("idea-status")).toHaveText("Shipped");
  await expect(visitor.getByTestId("vote-button")).toHaveCount(0);
  await expect(visitor.getByTestId("comment-form")).toBeVisible();
});

test("the owner's board: drag and menu moves, show more, tags, search and pages", async ({
  page,
}) => {
  test.slow();
  await signIn(page);
  const slug = await newProject(page);
  const feedback = `${app}/dashboard/projects/${slug}/feedback`;
  await page.goto(feedback, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Open feedback board" }).click();
  await expect(page.getByText("No ideas on the board yet.")).toBeVisible();
  // Twelve open ideas, every third with a tag, and thirty waiting.
  await query(
    `with b as (
       select b.* from board b join project p on p.id = b.project_id where p.slug = $1),
     c as (
       insert into idea_category (id, workspace_id, board_id, name, position)
       select gen_random_uuid(), workspace_id, id, 'Forms', 0 from b returning id)
     insert into idea (id, workspace_id, board_id, title, status, category_id, created_at)
     select gen_random_uuid(), b.workspace_id, b.id, 'Idea ' || n, 'open',
       case when n % 3 = 0 then c.id end, now() - (12 - n) * interval '1 minute'
     from b, c, generate_series(1, 12) n
     union all
     select gen_random_uuid(), b.workspace_id, b.id, 'Request ' || n, 'pending', null, now()
     from b, generate_series(1, 30) n`,
    [slug],
  );
  await page.goto(feedback, { waitUntil: "networkidle" });
  const open = page.getByTestId("ideas-open").getByRole("listitem");
  const planned = page.getByRole("region", { name: /^Planned/ });
  await expect(open).toHaveCount(8);
  await page.getByRole("button", { name: "Show 4 more" }).click();
  await expect(open).toHaveCount(12);

  // Dragged to Planned, then on from its menu; both are still there after a reload.
  // dragTo grabs another card when the page scrolls under it: Idea 12 is the newest, so on
  // top, and it is dropped on the column's heading, as the column's middle is off the screen.
  await page.evaluate(() => window.scrollTo(0, 0));
  await open
    .filter({ hasText: "Idea 12" })
    .dragTo(planned.getByRole("heading", { name: /^Planned/ }));
  await expect(planned).toContainText("Idea 12");
  await expect(page.getByRole("heading", { name: "Planned 1" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Idea 12: Planned." })).toBeAttached();
  await page.getByRole("button", { name: "Move Idea 11", exact: true }).click();
  await page.getByRole("menuitem", { name: "In progress" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Idea 11: In progress." }),
  ).toBeAttached();
  await page.reload({ waitUntil: "networkidle" });
  await expect(planned).toContainText("Idea 12");
  await expect(page.getByTestId("ideas-in_progress")).toContainText("Idea 11");
  await expect(page.getByRole("heading", { name: "Open 10" })).toBeVisible();

  // One tag, from the menu; then the search inside it.
  await page.getByRole("button", { name: "All tags" }).click();
  await page.getByRole("menuitemradio", { name: "Forms" }).click();
  await expect(open).toHaveCount(3);
  await page.getByLabel("Find an idea").fill("idea 9");
  await page.getByLabel("Find an idea").press("Enter");
  await expect(open).toHaveCount(1);
  await page.getByRole("link", { name: "Clear the search and tag" }).click();
  await expect(open).toHaveCount(8);

  // Waiting: 25 a page. On a phone the board has one column at a time.
  await page.getByRole("link", { name: "Waiting 30" }).click();
  await expect(page.getByTestId("owner-ideas").getByRole("listitem")).toHaveCount(25);
  await page.getByRole("link", { name: "Next" }).click();
  await expect(page.getByTestId("owner-ideas").getByRole("listitem")).toHaveCount(5);
  await page.setViewportSize(PHONE);
  await page.goto(feedback, { waitUntil: "networkidle" });
  await expect(planned).toBeHidden();
  await page.getByRole("button", { name: "Planned", exact: true }).click();
  await expect(planned).toBeVisible();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(PHONE.width);
});
