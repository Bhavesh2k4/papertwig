import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import {
  humanChecked,
  openNewProject,
  PHONE,
  projectAddress,
  projectName,
  query,
  signIn,
  subscribe,
  visit,
} from "./form-helpers";
import { googleChooses } from "./google-helpers";
import { app, uniqueIp } from "./sign-in-helpers";

// Phase 10: "Continue with Google" for a visitor, in place of an emailed code or link. The way to
// Google and back is followed for real up to Google's own page; what Google answers is a stand-in
// (google-helpers.ts).

const CUSTOMER = "http://customer.localhost:4398";
const EMAIL = { id: "mail", type: "email", label: "Your email", required: true, verify: true };
const WHY = { id: "why", type: "short_text", label: "Why us?", required: false };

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

/** A published form asking for a verified email, at /apply or another path. */
async function newVerifiedForm(slug: string, path = "apply", questions = [EMAIL, WHY]) {
  await query(
    `with f as (
       insert into form (id, workspace_id, project_id, name, slug, status, draft_schema)
       select gen_random_uuid(), workspace_id, id, 'Apply', $3, 'draft', $2::jsonb
       from project where slug = $1 returning id, workspace_id
     ), v as (
       insert into form_version (id, workspace_id, form_id, number, schema)
       select gen_random_uuid(), workspace_id, id, 1, $2::jsonb from f returning id, form_id
     ) select id, form_id from v`,
    [slug, JSON.stringify({ layout: "steps", questions }), path],
  );
  await query(
    `update form f set status = 'published', published_version_id = v.id
     from form_version v where v.form_id = f.id and f.slug = $2
       and f.project_id = (select id from project where slug = $1)`,
    [slug, path],
  );
}

/** A visitor's own browser, on a phone, with its own address for the rate limits. */
async function visitorOn(context: BrowserContext, url: string): Promise<Page> {
  const visitor = await context.newPage();
  const ip = uniqueIp();
  await visitor.route(`${new URL(url).origin}/**`, (route) =>
    route.continue({ headers: { ...route.request().headers(), "cf-connecting-ip": ip } }),
  );
  await visitor.setViewportSize(PHONE);
  await visitor.goto(url, { waitUntil: "networkidle" });
  return visitor;
}

test("on Free, a vote and a comment count at once with Google, and nothing is emailed", async ({
  page,
  context,
}) => {
  test.slow();
  await signIn(page);
  const slug = await newProject(page);
  const board = `http://${slug}.localhost:4302/feedback`;
  await page.goto(`${app}/dashboard/projects/${slug}/feedback`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Open feedback board" }).click();
  await expect(page.getByText("No ideas on the board yet.")).toBeVisible();
  const [idea] = await query<{ id: string }>(
    `insert into idea (id, workspace_id, board_id, title, status)
     select gen_random_uuid(), b.workspace_id, b.id, 'Dark mode', 'open'
     from board b join project p on p.id = b.project_id where p.slug = $1 returning id`,
    [slug],
  );
  const id = idea?.id ?? "";
  const votes = () =>
    query(
      `select r.email_normalised as email, v.confirmed_at is not null as counted
       from vote v join voter r on r.id = v.voter_id where v.idea_id = $1`,
      [id],
    );
  const comments = () =>
    query("select body, confirmed_at is not null as shown from comment where idea_id = $1", [id]);

  const opened = await googleChooses(context, "Ada@gmail.com");
  const visitor = await visitorOn(context, board);
  const vote = visitor.getByTestId("vote-button");
  await vote.click();
  const asking = visitor.getByTestId("vote-email-form");
  await asking.getByRole("button", { name: "Continue with Google" }).click();
  await expect(vote).toHaveAttribute("aria-pressed", "true");
  await expect(asking).toHaveCount(0);
  expect(await votes()).toEqual([{ email: "ada@gmail.com", counted: true }]);

  // Another browser: a comment, by the same person.
  await context.clearCookies({ name: "pt_voter" });
  await visitor.goto(`${board}/${id}`, { waitUntil: "networkidle" });
  const form = visitor.getByTestId("comment-form");
  await form.getByLabel("Your comment").fill("At last.");
  await form.getByRole("button", { name: "Post comment" }).click();
  await form.getByRole("button", { name: "Continue with Google" }).click();
  await expect(form.getByText("Thanks, your comment is posted.")).toBeVisible();
  expect(await comments()).toEqual([{ body: "At last.", shown: true }]);
  const width = await visitor.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(PHONE.width);
  expect(
    await query(
      `select 1 from outbox o join project p on p.workspace_id = o.workspace_id
       where p.slug = $1 and o.topic = 'board.verify_email'`,
      [slug],
    ),
  ).toEqual([]);

  // The window's own way: our page, the app, Google; and back, when the visitor says no there.
  const [first = ""] = opened;
  const start = await context.request.get(first, { maxRedirects: 0 });
  const ask = start.headers().location ?? "";
  expect(ask.startsWith(`${app}/visitor/google?ask=`)).toBe(true);
  const asked = await context.request.get(ask, { maxRedirects: 0 });
  const google = new URL(asked.headers().location ?? "");
  expect(google.host).toBe("accounts.google.com");
  expect(google.searchParams.get("redirect_uri")).toBe(`${app}/visitor/google/callback`);
  expect(google.searchParams.get("scope")).toBe("openid email");
  const state = google.searchParams.get("state") ?? "";
  const back = await context.request.get(`${app}/visitor/google/callback`, {
    params: { error: "access_denied", state },
  });
  const said = await back.text();
  expect(said).toContain(`const origin = "http://${slug}.localhost:4302";`);
  expect(said).toContain('"error":"cancelled"');
  // Used once: the browser no longer has what it started with.
  const again = await context.request.get(`${app}/visitor/google/callback`, {
    params: { error: "access_denied", state },
  });
  expect(await again.text()).toContain("const origin = null;");
});

test("a form's Verify email and the testimonial page take Google's word, on a paid plan only", async ({
  page,
  context,
}) => {
  test.slow();
  await signIn(page);
  const slug = await newProject(page);
  await newVerifiedForm(slug);
  await query("update project set testimonials_open = true where slug = $1", [slug]);
  await query(
    `insert into payment_connection (id, workspace_id, project_id, provider, secret, key_end)
     select gen_random_uuid(), workspace_id, id, 'stripe', '{}', '4f2a' from project where slug = $1`,
    [slug],
  );
  const pages = `http://${slug}.localhost:4302`;
  const google = (on: Page) => on.getByRole("button", { name: "Continue with Google" });

  // Free: neither asks for a proof, so neither offers Google.
  const free = await visit(context, `${pages}/apply`, PHONE);
  await expect(free.getByLabel("Your email")).toBeVisible();
  await expect(google(free)).toHaveCount(0);
  await free.goto(`${pages}/testimonial`, { waitUntil: "networkidle" });
  await expect(free.getByLabel("Your name")).toBeVisible();
  await expect(google(free)).toHaveCount(0);

  await subscribe(page);
  await googleChooses(context, "ada@gmail.com");
  const visitor = await visit(context, `${pages}/apply`, PHONE);
  await expect(visitor.getByText("We’ll email you a code to confirm it.")).toBeVisible();
  // Google goes on to the next question by itself.
  await google(visitor).click();
  await expect(visitor.getByLabel("Why us?")).toBeVisible();
  // Back on it, the same choice: still confirmed, but another address is not the one Google proved.
  const back = visitor.getByRole("button", { name: /^(Back|Previous)/ });
  await back.click();
  const box = visitor.getByLabel("Your email");
  await expect(box).toHaveValue("ada@gmail.com");
  await expect(visitor.getByText("Email confirmed")).toBeVisible();
  await expect(google(visitor)).toBeVisible();
  await box.fill("eve@gmail.com");
  await expect(visitor.getByText("Email confirmed")).toHaveCount(0);
  await google(visitor).click();
  await expect(visitor.getByLabel("Why us?")).toBeVisible();
  await back.click();
  await expect(box).toHaveValue("ada@gmail.com");
  // Confirmed already, so OK asks for no code.
  await visitor.getByRole("button", { name: "OK" }).click();
  await visitor.getByLabel("Why us?").fill("Because.");
  await humanChecked(visitor);
  await visitor.getByRole("button", { name: "Submit" }).click();
  await expect(visitor.getByRole("heading", { name: "Thank you" })).toBeVisible();
  expect(
    await query(
      `select proved_email from submission s join form f on f.id = s.form_id
       join project p on p.id = f.project_id where p.slug = $1`,
      [slug],
    ),
  ).toEqual([{ proved_email: "ada@gmail.com" }]);

  // The last question: Google confirms it, and sending stays the visitor's own press.
  await newVerifiedForm(slug, "last", [EMAIL]);
  const last = await visit(context, `${pages}/last`, PHONE);
  await google(last).click();
  await expect(last.getByText("Email confirmed")).toBeVisible();
  await expect(last.getByRole("button", { name: "Submit" })).toBeEnabled();
  await expect(last.getByRole("heading", { name: "Thank you" })).toHaveCount(0);

  await visitor.goto(`${pages}/testimonial`, { waitUntil: "networkidle" });
  const form = visitor.getByTestId("testimonial-form");
  await form.getByLabel("5 of 5 stars").check();
  await form.getByLabel("Your testimonial").fill("Worth every penny.");
  await form.getByLabel("Your name").fill("Ada Lovelace");
  await google(visitor).click();
  await expect(form.getByText("Email confirmed")).toBeVisible();
  await expect(form.getByLabel(/^Email you paid with/)).toHaveValue("ada@gmail.com");
  await form.getByLabel(/^I agree to Acme publishing/).check();
  await humanChecked(visitor);
  await form.getByRole("button", { name: "Send testimonial" }).click();
  await expect(visitor.getByRole("heading", { name: "Thank you!" })).toBeVisible();
  expect(
    await query(
      `select author_email from testimonial t join project p on p.id = t.project_id
       where p.slug = $1`,
      [slug],
    ),
  ).toEqual([{ author_email: "ada@gmail.com" }]);
});

test.describe("in a form on a customer's site", () => {
  // As embed.spec.ts: Chrome asks before a site reaches the local network.
  test.use({ permissions: ["local-network-access"] });

  test("Google's window answers, and the form says so when the site cuts it off", async ({
    page,
    context,
  }) => {
    test.slow();
    await signIn(page);
    await subscribe(page);
    const slug = await newProject(page);
    await newVerifiedForm(slug);
    await googleChooses(context, "ada@gmail.com");
    const visitor = await context.newPage();
    await visitor.route(`${CUSTOMER}/**`, (route) =>
      route.fulfill({
        contentType: "text/html",
        headers: route.request().url().endsWith("/isolated")
          ? { "cross-origin-opener-policy": "same-origin" }
          : {},
        body: `<!doctype html><html lang="en"><title>Shop</title><iframe title="Apply" width="500" height="700" src="http://${slug}.localhost:4302/embed/apply"></iframe></html>`,
      }),
    );
    const form = visitor.frameLocator("iframe[title=Apply]");
    const google = form.getByRole("button", { name: "Continue with Google" });

    await visitor.goto(`${CUSTOMER}/isolated`, { waitUntil: "networkidle" });
    await google.click();
    await expect(
      form.getByText("Google's window can't open here.", { exact: false }),
    ).toBeVisible();
    await expect(google).toBeEnabled();

    // After it, for a form answered in part opens where it was left.
    await visitor.goto(`${CUSTOMER}/`, { waitUntil: "networkidle" });
    await google.click();
    await expect(form.getByLabel("Why us?")).toBeVisible();
  });
});
