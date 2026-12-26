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
import { app, uniqueIp } from "./sign-in-helpers";

// Phase 7 slice 10: Acorn Feedback's webhooks, on Free's one webhook. A new webhook takes
// every event; the owner picks some in "Choose events". A visitor's idea and the owner's
// approval each write a `webhook.feedback` job; an event the webhook doesn't take writes
// none, and form webhooks keep their forms. No jobs Worker runs here, so the deliveries and
// sends are covered by the database and unit tests (feedback-webhook.db.test.ts, apps/jobs
// webhook-send.test.ts); the log's lines for feedback events are set up through SQL.

const HOOK = "https://hooks.example.com/feedback";
const WEBHOOKS = `${app}/dashboard/settings/webhooks`;

async function newBoard(page: Page): Promise<{ slug: string; ws: string }> {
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
  const [row] = await query<{ ws: string }>(
    "select workspace_id as ws from project where slug = $1",
    [slug],
  );
  if (!row) throw new Error("no project");
  return { slug, ws: row.ws };
}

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

async function suggest(context: BrowserContext, board: string, title: string): Promise<void> {
  const visitor = await visitBoard(context, board);
  const form = visitor.getByTestId("idea-form");
  await openWith(visitor.getByRole("button", { name: "Suggest an idea" }), form);
  await form.getByLabel("Title").fill(title);
  await form.getByLabel("Email").fill("visitor@example.com");
  await humanChecked(visitor);
  await form.getByRole("button", { name: "Send idea" }).click();
  await expect(visitor.getByText("Thanks! Your idea is in.")).toBeVisible();
  await visitor.close();
}

const jobs = async (ws: string) =>
  (
    await query<{ n: number }>(
      "select count(*)::int as n from outbox where workspace_id = $1 and topic = 'webhook.feedback'",
      [ws],
    )
  )[0]?.n;

test("feedback webhooks: chosen events, a job per idea and approval, the log's lines", async ({
  page,
  context,
}) => {
  test.slow();
  await signIn(page);
  const { slug, ws } = await newBoard(page);
  const board = `http://${slug}.localhost:4302/feedback`;

  // A new webhook takes every event.
  await page.goto(WEBHOOKS, { waitUntil: "networkidle" });
  await page.getByLabel("Endpoint URL").fill(HOOK);
  await page.getByRole("button", { name: "Add webhook" }).click();
  await expect(page.getByTestId("webhook-secret")).toBeVisible();
  const card = page.getByRole("region", { name: `Webhook ${HOOK}` });
  await expect(card.getByTestId("webhook-events")).toHaveText("Every event");

  // Only ideas and status changes; none is refused.
  await card.getByRole("button", { name: "Choose events" }).click();
  const dialog = page.getByRole("dialog");
  for (const name of ["Form responses", "New comments", "Changelog posts"]) {
    await dialog.getByRole("checkbox", { name }).click();
  }
  await expect(dialog.getByRole("switch", { name: /All forms/ })).toHaveCount(0);
  await dialog.getByRole("checkbox", { name: "New ideas" }).click();
  await dialog.getByRole("checkbox", { name: "Idea status changes" }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Choose at least one event.")).toBeVisible();
  await dialog.getByRole("checkbox", { name: "New ideas" }).click();
  await dialog.getByRole("checkbox", { name: "Idea status changes" }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card.getByTestId("webhook-events")).toHaveText("New ideas · Idea status changes");
  const [saved] = await query<{ events: string[] }>(
    "select events from webhook_endpoint where workspace_id = $1",
    [ws],
  );
  expect(saved?.events).toEqual(["feedback.idea.created", "feedback.idea.status_changed"]);

  // A visitor's idea writes one job; the owner's approval another.
  expect(await jobs(ws)).toBe(0);
  await suggest(context, board, "Zapier integration");
  expect(await jobs(ws)).toBe(1);
  await page.goto(`${app}/dashboard/projects/${slug}/feedback?show=pending`, {
    waitUntil: "networkidle",
  });
  await page
    .getByTestId("owner-ideas")
    .getByRole("button", { name: "Approve Zapier integration" })
    .click();
  await expect(page.getByText("Nothing waiting.")).toBeVisible();
  await expect.poll(() => jobs(ws)).toBe(2);

  // Turned off, it takes nothing.
  await page.goto(WEBHOOKS, { waitUntil: "networkidle" });
  await card.getByRole("button", { name: "Turn off" }).click();
  await expect(card.getByRole("button", { name: "Turn on" })).toBeVisible();
  await suggest(context, board, "Slack alerts");
  expect(await jobs(ws)).toBe(2);

  // The log says what each line is about.
  const [endpoint] = await query<{ id: string }>(
    "select id from webhook_endpoint where workspace_id = $1",
    [ws],
  );
  if (!endpoint) throw new Error("no endpoint");
  await query(
    `insert into webhook_delivery (id, workspace_id, endpoint_id, event, subject_id, subject_at,
       detail, status, attempts, last_status_code, delivered_at)
     values (gen_random_uuid(), $1, $2, 'feedback.idea.status_changed', gen_random_uuid(), now(),
       '{"from":"pending","to":"open"}', 'delivered', 1, 200, now()),
       (gen_random_uuid(), $1, $2, 'feedback.idea.created', gen_random_uuid(), now(),
       null, 'gone', 1, null, null)`,
    [ws, endpoint.id],
  );
  await page.reload({ waitUntil: "networkidle" });
  const log = card.getByRole("list", { name: "Deliveries" });
  await expect(log).toContainText("Status: Waiting for approval → Open · 200");
  await expect(log).toContainText("Deleted before sending");
  await expect(log).toContainText("New idea");
  await page.setViewportSize(PHONE);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(PHONE.width);
});
