import { expect, type Page, test } from "@playwright/test";
import {
  addQuestion,
  formIdOf,
  humanChecked,
  newForm,
  openNewProject,
  PHONE,
  projectAddress,
  projectName,
  publish,
  query,
  signIn,
  subscribe,
  userIdOf,
} from "./form-helpers";
import { app, uniqueIp } from "./sign-in-helpers";

// Phase 9 slice 5: what a plan's limit holds back is said where the owner looks for it, with
// a way to the plans; and past the plan's testimonials the form still takes one. The jobs
// Worker, which shows them later, does not run under e2e: packages/db release.db.test.ts and
// held-email.db.test.ts prove that part.

async function noSidewaysScroll(page: Page) {
  const wide = () => document.documentElement.scrollWidth > document.documentElement.clientWidth;
  expect(await page.evaluate(wide)).toBe(false);
}

/** Both sizes, for a look at them (AGENTS.md, UI standards). */
async function shoot(page: Page, name: string) {
  await page.setViewportSize(PHONE);
  await noSidewaysScroll(page);
  await page.screenshot({ path: `test-results/${name}-390.png` });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: `test-results/${name}-1440.png` });
}

test("locked responses and signups, and unlocked ones not emailed yet, are counted where they belong", async ({
  page,
}) => {
  await signIn(page);
  const { formUrl } = await newForm(page, "Launch");
  const formId = formIdOf(formUrl);
  await addQuestion(page, "Short text", "Name");
  await publish(page);
  // A waitlist after a busy month on Free: 1,200 signups locked, one unlocked whose email
  // hasn't gone out yet; and 300 responses this month, on the account's count only.
  await query("update form set kind = 'waitlist' where id = $1", [formId]);
  await query(
    `insert into waitlist (form_id, workspace_id, next_seq)
     select id, workspace_id, 1 from form where id = $1`,
    [formId],
  );
  await query(
    `with stored as (
       insert into submission (id, workspace_id, form_id, version_id, created_at, answers, hidden,
         email, status, counted, alerted_at)
       select gen_random_uuid(), workspace_id, id, published_version_id,
         now() - n * interval '1 second', '{}', '{}', 'p' || n || '@example.test',
         case when n = 1201 then 'accepted' else 'over_quota' end, true, now()
       from form, generate_series(1, 1201) as n where id = $1
       returning id, workspace_id, form_id, created_at, email, status
     )
     insert into waitlist_entry (id, workspace_id, form_id, join_seq, submission_id,
       submission_created_at, email_normalised, email_canonical, ref_code, verify_held_at)
     select gen_random_uuid(), workspace_id, form_id, 1, id, created_at, email, email,
       left(md5(id::text), 10), now() from stored where status = 'accepted'`,
    [formId],
  );
  await query(
    `insert into account_usage (user_id, metric, period, count)
     values ($1, 'responses', to_char(now() at time zone 'utc', 'YYYY-MM'), 300)`,
    [await userIdOf(page)],
  );

  await page.goto(`${formUrl}/responses`);
  // The form's own pages have no main landmark to look in.
  const notice = page.getByRole("status");
  await expect(notice).toHaveText(
    "1,200 locked responses. Upgrade to Starter to unlock them. See plans",
  );
  await shoot(page, "held-responses");

  await page.goto(`${formUrl}/waitlist`);
  await expect(notice).toContainText(
    "1,200 locked signups. Upgrade to Starter to unlock them and add them to the list.",
  );
  await expect(notice).toContainText("1 unlocked signup is waiting for their confirmation email.");
  await shoot(page, "held-waitlist");
  await notice.getByRole("link", { name: "See plans" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/settings/plan`);
  await expect(page.getByText("300 / 1,000", { exact: true })).toBeVisible();
  await expect(page.getByText("1,200 / 5,000", { exact: true })).toBeVisible();
  await shoot(page, "held-plan");

  // On Pro, before the jobs Worker has run: nothing above it to offer.
  await subscribe(page, "pro");
  await page.goto(`${formUrl}/responses`);
  await expect(notice).toHaveText("1,200 locked responses. They are being unlocked now.");
});

test("on Pro the extra ones show with a warning, and the forms close at 75,000 in a month", async ({
  page,
  context,
}) => {
  await signIn(page);
  await subscribe(page, "pro");
  const { host, formUrl } = await newForm(page, "Survey");
  await addQuestion(page, "Short text", "Name");
  await publish(page);
  const userId = await userIdOf(page);
  const month = (count: number) =>
    query(
      `insert into account_usage (user_id, metric, period, count)
       values ($1, 'responses', to_char(now() at time zone 'utc', 'YYYY-MM'), $2)
       on conflict (user_id, metric, period) do update set count = excluded.count`,
      [userId, count],
    );
  await month(27_000);
  const contact = { name: "Contact us for custom pricing" };
  const over = "2,000 responses more than Pro’s 25,000 this month. You see them all as usual.";
  await page.goto(`${app}/dashboard/projects`);
  const banner = page.getByRole("status").filter({ hasText: "responses more than" });
  await expect(banner).toContainText(over);
  await expect(banner.getByRole("link", contact)).toHaveAttribute(
    "href",
    /^mailto:support@papertwig\.com/,
  );
  await page.goto(`${formUrl}/responses`);
  await expect(page.getByRole("status")).toContainText(over);
  await shoot(page, "pro-over-responses");
  await page.goto(`${app}/dashboard/settings/plan`);
  await expect(page.getByText("2,000 / 50,000", { exact: true })).toBeVisible();
  await shoot(page, "pro-over-plan");

  // Still open to visitors, until the month's most.
  const visitor = await context.newPage();
  await visitor.goto(`${host}/survey`);
  await expect(visitor.getByLabel("Name")).toBeVisible();
  await month(75_000);
  await visitor.reload();
  await expect(visitor.getByText("This form stopped accepting responses.")).toBeVisible();
  await visitor.close();
  await page.goto(`${formUrl}/responses`);
  await expect(page.getByRole("status")).toContainText(
    "Your forms are closed until next month: Pro takes no more than 75,000 responses a month.",
  );
});

test("at the plan's most locked responses the forms close, and an upgrade opens them", async ({
  page,
  context,
}) => {
  await signIn(page);
  const { host, formUrl } = await newForm(page, "Survey");
  const formId = formIdOf(formUrl);
  const project = `${app}/dashboard/projects/${new URL(host).hostname.split(".")[0]}`;
  await addQuestion(page, "Short text", "Name");
  await publish(page);
  await query(
    `insert into submission (id, workspace_id, form_id, version_id, created_at, answers, hidden,
       status, counted, alerted_at)
     select gen_random_uuid(), workspace_id, id, published_version_id,
       now() - n * interval '1 second', '{}', '{}', 'over_quota', true, now()
     from form, generate_series(1, 5000) as n where id = $1`,
    [formId],
  );

  const visitor = await context.newPage();
  await visitor.goto(`${host}/survey`);
  await expect(visitor.getByText("This form stopped accepting responses.")).toBeVisible();
  await expect(visitor.getByLabel("Name")).toHaveCount(0);
  await expect(visitor.getByText(/paused|upgrade|locked/i)).toHaveCount(0);
  await shoot(visitor, "stopped-form");

  await page.goto(`${project}/forms`);
  const banner = page.getByRole("status").filter({ hasText: "5,000 locked responses." });
  await expect(banner).toContainText(
    "Your forms are closed until you upgrade to Starter: Free keeps no more than 5,000 locked responses.",
  );
  await expect(page.getByRole("link", { name: /^Closed/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Live/ })).toHaveCount(0);
  await shoot(page, "stopped-forms");
  await page.goto(`${formUrl}/responses`);
  await expect(page.getByText("Closed", { exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Your forms are closed until you upgrade");
  await shoot(page, "stopped-responses");
  await page.goto(project);
  await expect(page.getByRole("region", { name: "First steps" })).toBeVisible();
  await expect(banner).toContainText("Your forms are closed until you upgrade to Starter");
  await banner.getByRole("link", { name: "Upgrade" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/settings/plan`);
  await expect(page.getByText("5,000 / 5,000", { exact: true })).toBeVisible();
  await shoot(page, "stopped-plan");

  // Starter keeps more, so the form is open before the jobs Worker has unlocked any.
  await subscribe(page, "starter");
  await visitor.reload();
  await expect(visitor.getByLabel("Name")).toBeVisible();
  await visitor.close();
  await page.goto(`${formUrl}/responses`);
  await expect(page.getByText("Live", { exact: true })).toBeVisible();
});

test("past the plan's testimonials the form still takes one, hidden from the queue", async ({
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
  await query("update project set testimonials_open = true where slug = $1", [slug]);
  await query(
    `insert into testimonial (id, workspace_id, project_id, rating, text, author_name, status,
       consent_at)
     select gen_random_uuid(), workspace_id, id, 5, 'Lovely ' || n, 'Ada', 'approved', now()
     from project, generate_series(1, 15) as n where slug = $1`,
    [slug],
  );
  const testimonials = `${app}/dashboard/projects/${slug}/testimonials`;
  await page.goto(testimonials);
  await expect(page.getByText("is hidden")).toHaveCount(0);

  // From its own address (rate limits are per address), as in testimonials.spec.ts.
  const visitor = await context.newPage();
  const ip = uniqueIp();
  const origin = `http://${slug}.localhost:4302`;
  await visitor.route(`${origin}/**`, (route) =>
    route.continue({ headers: { ...route.request().headers(), "cf-connecting-ip": ip } }),
  );
  await visitor.setViewportSize(PHONE);
  await visitor.goto(`${origin}/testimonial`, { waitUntil: "networkidle" });
  const form = visitor.getByTestId("testimonial-form");
  await form.getByLabel("5 of 5 stars").check();
  await form.getByLabel("Your testimonial").fill("The sixteenth");
  await form.getByLabel("Your name").fill("Grace Hopper");
  await humanChecked(visitor);
  await form.getByLabel(/^I agree to Acme publishing/).check();
  await form.getByRole("button", { name: "Send testimonial" }).click();
  await expect(visitor.getByText("Thank you! Your testimonial is in.")).toBeVisible();
  await visitor.close();

  await page.goto(testimonials);
  await expect(page.getByRole("main").getByRole("status").first()).toContainText(
    "1 testimonial is hidden: the plan’s testimonials are all in use. It’s kept, and shows after an upgrade or once another is deleted.",
  );
  await expect(page.getByText("The sixteenth")).toHaveCount(0);
  await shoot(page, "held-testimonials");
});

test("Webhooks counts the endpoints of all the owner's workspaces", async ({ page }) => {
  await signIn(page);
  await query(
    `with other as (
       insert into organization (id, name, slug, created_at)
       values ('org-' || $1, 'Second', 'org-' || $1, now()) returning id
     ), owner as (
       insert into member (id, organization_id, user_id, role, created_at)
       select 'member-' || $1, id, $1, 'owner', now() from other returning organization_id
     )
     insert into webhook_endpoint (id, workspace_id, url, secret)
     select gen_random_uuid(), organization_id, 'https://hooks.example.com/a', '{}' from owner`,
    [await userIdOf(page)],
  );
  await page.goto(`${app}/dashboard/settings/webhooks`);
  await expect(page.getByText("1 of 1", { exact: true })).toBeVisible();
  await expect(page.getByText("1 endpoint is in your other workspaces.")).toBeVisible();
  await expect(page.getByLabel("Endpoint URL")).toHaveCount(0);
  await shoot(page, "held-webhooks");
});
