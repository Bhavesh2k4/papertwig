import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import {
  addQuestion,
  formIdOf,
  humanChecked,
  newForm,
  PDF,
  PHONE,
  publish,
  query,
  signIn,
  visit,
} from "./form-helpers";
import { app } from "./sign-in-helpers";

// Phase 3 slice 8: the owner reads responses in the inbox: table, search, detail, Spam,
// restore and delete. Visitors submit through the real page (Turnstile test keys).

/** A visitor answers the one short-text question `label` and submits. */
async function answer(
  context: BrowserContext,
  url: string,
  label: string,
  text: string,
  spam = false,
): Promise<void> {
  const visitor = await visit(context, url);
  await visitor.getByLabel(label).fill(text);
  // People never see this input; a bot filling every field does.
  if (spam)
    await visitor.locator("input[name=website]").fill("https://spam.example", { force: true });
  await humanChecked(visitor);
  await visitor.getByRole("button", { name: "Submit" }).click();
  await expect(visitor.getByRole("heading", { name: "Thank you" })).toBeVisible();
  await visitor.close();
}

async function usageOf(formId: string): Promise<number> {
  const [row] = await query<{ count: number }>(
    "select count from usage_counter where metric = 'responses' and workspace_id = (select workspace_id from form where id = $1)",
    [formId],
  );
  return row?.count ?? 0;
}

const table = (page: Page) => page.getByRole("table");

test("the owner searches, opens, moves to Spam, restores and deletes responses", async ({
  page,
  context,
}) => {
  test.setTimeout(60_000); // three visitors submit through Turnstile first
  await signIn(page);
  const { host, formUrl } = await newForm(page, "Feedback");
  // Its address is /feedback-form: /feedback is the project's feedback board (Phase 7).
  await addQuestion(page, "Short text", "Your name");
  await publish(page);
  const formId = formIdOf(formUrl);
  await answer(context, `${host}/feedback-form`, "Your name", "Ada Lovelace");
  await answer(context, `${host}/feedback-form`, "Your name", "Grace Hopper");
  await answer(context, `${host}/feedback-form`, "Your name", "Buy pills", true);
  expect(await usageOf(formId)).toBe(2);

  // From the builder to the table: the answers, newest first; spam is not here.
  await page
    .getByRole("navigation", { name: "Form" })
    .getByRole("link", { name: "Responses" })
    .click();
  await expect(page).toHaveURL(`${formUrl}/responses`);
  await expect(table(page).getByRole("columnheader", { name: "Your name" })).toBeVisible();
  const names = table(page).locator("tbody tr td:nth-child(3)");
  await expect(names).toHaveText(["Grace Hopper", "Ada Lovelace"]);

  // Search on the server; the empty result says so and can be cleared.
  await page.getByRole("searchbox", { name: "Search answers" }).fill("lovelace");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(names).toHaveText(["Ada Lovelace"]);
  await page.getByRole("searchbox", { name: "Search answers" }).fill("50%_off");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByRole("heading", { name: "No responses match" })).toBeVisible();
  await page.getByRole("link", { name: "Clear search" }).click();
  await expect(names).toHaveCount(2);

  // The detail page, then to Spam from there.
  await table(page).getByRole("row").filter({ hasText: "Ada Lovelace" }).getByRole("link").click();
  await expect(page.getByRole("heading", { name: "Response to Feedback" })).toBeVisible();
  await expect(page.getByRole("definition")).toHaveText("Ada Lovelace");
  await page.getByRole("button", { name: "Move to Spam" }).click();
  await expect(page.getByRole("status")).toHaveText("Moved 1 response to Spam.");
  await expect(page.locator("[data-slot=badge]", { hasText: "Spam" })).toBeVisible();
  expect(await usageOf(formId)).toBe(2);

  // Spam has the honeypot's response and Ada. Restoring the bot's counts it, once.
  await page.getByRole("link", { name: "Spam" }).click();
  await expect(names).toHaveText(["Buy pills", "Ada Lovelace"]);
  await page.getByRole("checkbox", { name: "Select all on this page" }).check();
  await page.getByRole("button", { name: "Selected are not spam" }).click();
  // Spam is now empty, so its empty state replaces the table (and the message with it).
  await expect(page.getByRole("heading", { name: "No spam" })).toBeVisible();
  expect(await usageOf(formId)).toBe(3);

  // Delete one from the Inbox after confirming; the month's count stays.
  await page
    .getByRole("navigation", { name: "Folders" })
    .getByRole("link", { name: "Inbox" })
    .click();
  await expect(names).toHaveCount(3);
  await table(page)
    .getByRole("row")
    .filter({ hasText: "Grace Hopper" })
    .getByRole("checkbox")
    .check();
  await page.getByRole("button", { name: "Delete selected" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("status")).toHaveText("Deleted 1 response.");
  await expect(names).toHaveText(["Buy pills", "Ada Lovelace"]);
  expect(await query("select id from submission where form_id = $1", [formId])).toHaveLength(2);
  expect(await usageOf(formId)).toBe(3);
});

test("past the monthly cap, responses are counted but not shown", async ({ page, context }) => {
  await signIn(page);
  const { host, formUrl } = await newForm(page, "Survey");
  await addQuestion(page, "Short text", "Comment");
  await publish(page);
  const formId = formIdOf(formUrl);
  await query(
    `insert into usage_counter (workspace_id, metric, period, count)
     select workspace_id, 'responses', to_char(now() at time zone 'utc', 'YYYY-MM'), 10000
     from form where id = $1`,
    [formId],
  );
  // The plan's limit is the account's month (Phase 6b slice 1).
  await query(
    `insert into account_usage (user_id, metric, period, count)
     select m.user_id, 'responses', to_char(now() at time zone 'utc', 'YYYY-MM'), 10000
     from form f join member m on m.organization_id = f.workspace_id and m.role = 'owner'
     where f.id = $1`,
    [formId],
  );
  await answer(context, `${host}/survey`, "Comment", "Secret over the cap");

  await page.goto(`${formUrl}/responses`);
  await expect(page.getByText("1 response is hidden")).toBeVisible();
  await expect(page.getByRole("heading", { name: "No responses yet" })).toBeVisible();
  await expect(page.getByText("Secret over the cap")).toHaveCount(0);
  const [row] = await query<{ id: string }>("select id from submission where form_id = $1", [
    formId,
  ]);
  // A soft 404 (the dashboard's loading boundary has started streaming; form-builder.spec).
  await page.goto(`${formUrl}/responses/${row?.id}`);
  await expect(page.getByRole("heading", { name: "Nothing's nested here." })).toBeVisible();
});

test("on a phone the owner opens a response's file; other workspaces see nothing", async ({
  page,
  context,
  browser,
}) => {
  await signIn(page);
  const { host, formUrl } = await newForm(page, "Apply");
  await addQuestion(page, "File upload", "Your CV");
  await addQuestion(page, "Short text", "Your name");
  await publish(page);
  const formId = formIdOf(formUrl);

  const visitor = await visit(context, `${host}/apply`);
  await visitor
    .getByLabel("Your CV")
    .setInputFiles({ name: "cv.pdf", mimeType: "application/pdf", buffer: PDF });
  await expect(visitor.getByRole("button", { name: "Remove cv.pdf" })).toBeVisible();
  await visitor.getByRole("button", { name: "Next" }).click();
  await visitor.getByLabel("Your name").fill("Ada");
  await humanChecked(visitor);
  await visitor.getByRole("button", { name: "Submit" }).click();
  await expect(visitor.getByRole("heading", { name: "Thank you" })).toBeVisible();

  await page.setViewportSize(PHONE);
  await page.goto(`${formUrl}/responses`);
  await expect(table(page).locator("tbody tr")).toHaveCount(1);
  await expect(table(page).locator("tbody tr")).toContainText("1 file");
  // The page itself never scrolls sideways; a wide table scrolls inside its own box.
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(PHONE.width);

  await table(page).getByRole("link").click();
  const link = page.getByRole("link", { name: "cv.pdf" });
  await expect(link).toBeVisible();
  const href = (await link.getAttribute("href")) ?? "";
  const opened = await page.request.get(`${app}${href}`, { maxRedirects: 0 });
  expect(opened.status()).toBe(303);
  expect(opened.headers().location ?? "").toMatch(new RegExp(`^${host}/files/`));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    PHONE.width,
  );

  // Another signed-in owner gets the not-found page for the list and the response.
  const [row] = await query<{ id: string }>("select id from submission where form_id = $1", [
    formId,
  ]);
  const other = await browser.newContext();
  const stranger = await other.newPage();
  await signIn(stranger);
  for (const url of [`${formUrl}/responses`, `${formUrl}/responses/${row?.id}`]) {
    await stranger.goto(url);
    await expect(stranger.getByRole("heading", { name: "Nothing's nested here." })).toBeVisible();
    // Exact: the random ids in the address can contain "ada".
    await expect(stranger.getByText("Ada", { exact: true })).toHaveCount(0);
  }
  await other.close();
});
