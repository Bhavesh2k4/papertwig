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

// Phase 3 slice 8: the owner reads responses in the inbox: list, search, table, Spam,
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

const list = (page: Page) => page.getByRole("list", { name: /^(Responses|Spam)$/ });
const people = (page: Page) => list(page).getByRole("link");
const opened = (page: Page) => page.getByRole("region", { name: "Response", exact: true });
const selected = (page: Page) => page.getByRole("region", { name: "Selected responses" });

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

  // From the builder to the list, newest first and the first one open; spam is not here.
  await page
    .getByRole("navigation", { name: "Form" })
    .getByRole("link", { name: "Responses" })
    .click();
  await expect(page).toHaveURL(`${formUrl}/responses`);
  await expect(people(page)).toHaveText([/^Grace Hopper/, /^Ada Lovelace/]);
  await expect(opened(page).getByRole("heading", { name: "Grace Hopper" })).toBeVisible();

  // Search on the server; the empty result says so and can be cleared.
  const search = page.getByRole("searchbox", { name: "Search answers" });
  await search.fill("lovelace");
  await search.press("Enter");
  await expect(people(page)).toHaveText([/^Ada Lovelace/]);
  await search.fill("50%_off");
  await search.press("Enter");
  await expect(page.getByText("Nothing matches “50%_off”.")).toBeVisible();
  await page.getByRole("link", { name: "Clear search" }).click();
  await expect(people(page)).toHaveCount(2);

  // Open the next one from the pane, then to Spam from there.
  await opened(page).getByRole("link", { name: "Next response" }).click();
  await expect(opened(page).getByRole("heading", { name: "Ada Lovelace" })).toBeVisible();
  await expect(opened(page).getByText("1 of 1 answered")).toBeVisible();
  await opened(page).getByRole("button", { name: "Move to Spam" }).click();
  await expect(page.getByRole("status")).toHaveText("Moved 1 response to Spam.");
  await expect(people(page)).toHaveText([/^Grace Hopper/]);
  expect(await usageOf(formId)).toBe(2);

  // Spam has the honeypot's response and Ada. Restoring the bot's counts it, once.
  const folders = page.getByRole("navigation", { name: "Folders" });
  await folders.getByRole("link", { name: "Spam 2" }).click();
  await expect(people(page)).toHaveText([/^Buy pills/, /^Ada Lovelace/]);
  await page.getByRole("checkbox", { name: "Select Buy pills" }).check();
  await selected(page).getByRole("button", { name: "Select all 2" }).click();
  await selected(page).getByRole("button", { name: "Not spam" }).click();
  await expect(page.getByRole("heading", { name: "No spam" })).toBeVisible();
  expect(await usageOf(formId)).toBe(3);

  // Delete one from the Inbox after confirming; the month's count stays.
  await folders.getByRole("link", { name: "Inbox 3" }).click();
  await expect(people(page)).toHaveCount(3);
  await page.getByRole("checkbox", { name: "Select Grace Hopper" }).check();
  await selected(page).getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("status")).toHaveText("Deleted 1 response.");
  await expect(people(page)).toHaveText([/^Buy pills/, /^Ada Lovelace/]);
  expect(await query("select id from submission where form_id = $1", [formId])).toHaveLength(2);
  expect(await usageOf(formId)).toBe(3);
});

test("the table shows every question, hides columns and opens a response over it", async ({
  page,
  context,
}) => {
  await signIn(page);
  const { host, formUrl } = await newForm(page, "Feedback");
  await addQuestion(page, "Short text", "Your name");
  await publish(page);
  await answer(context, `${host}/feedback-form`, "Your name", "Ada Lovelace");

  await page.goto(`${formUrl}/responses`);
  await page
    .getByRole("navigation", { name: "Layout" })
    .getByRole("link", { name: "Table" })
    .click();
  const table = page.getByRole("table", { name: "Responses" });
  const column = table.getByRole("columnheader", { name: "Your name" });
  await expect(column).toBeVisible();
  await expect(table.getByRole("cell")).toHaveText(["Ada Lovelace"]);

  // A hidden column stays hidden in this browser.
  await page.getByRole("button", { name: /^Columns/ }).click();
  await page.getByRole("menuitemcheckbox", { name: "Your name" }).click();
  await expect(column).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "Columns 0" })).toBeVisible();
  await expect(column).toHaveCount(0);

  // Opened over the table; closing it leaves the table where it was.
  await table.getByRole("link", { name: /^Ada Lovelace/ }).click();
  const panel = page.getByRole("dialog", { name: "Response" });
  await expect(panel.getByRole("heading", { name: "Ada Lovelace" })).toBeVisible();
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(`${formUrl}/responses?as=table`);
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
  await expect(page.getByText("1 locked response.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "No responses yet" })).toBeVisible();
  await expect(page.getByText("Secret over the cap")).toHaveCount(0);
  const [row] = await query<{ id: string }>("select id from submission where form_id = $1", [
    formId,
  ]);
  // A soft 404 (the dashboard's loading boundary has started streaming; form-builder.spec).
  await page.goto(`${formUrl}/responses/${row?.id}`);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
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
  await expect(people(page)).toHaveText([/^Ada.*1 file$/]);
  // The list alone, until one is opened; the page never scrolls sideways.
  await expect(opened(page)).toBeHidden();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(PHONE.width);

  await people(page).click();
  const link = page.getByRole("link", { name: "cv.pdf" });
  await expect(link).toBeVisible();
  await expect(list(page)).toBeHidden();
  const href = (await link.getAttribute("href")) ?? "";
  const file = await page.request.get(`${app}${href}`, { maxRedirects: 0 });
  expect(file.status()).toBe(303);
  expect(file.headers().location ?? "").toMatch(new RegExp(`^${host}/files/`));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    PHONE.width,
  );
  await opened(page).getByRole("link", { name: "Inbox" }).click();
  await expect(people(page)).toBeVisible();

  // Another signed-in owner gets the not-found page for the list and the response.
  const [row] = await query<{ id: string }>("select id from submission where form_id = $1", [
    formId,
  ]);
  const other = await browser.newContext();
  const stranger = await other.newPage();
  await signIn(stranger);
  for (const url of [`${formUrl}/responses`, `${formUrl}/responses/${row?.id}`]) {
    await stranger.goto(url);
    await expect(stranger.getByRole("heading", { name: "Page not found" })).toBeVisible();
    // Exact: the random ids in the address can contain "ada".
    await expect(stranger.getByText("Ada", { exact: true })).toHaveCount(0);
  }
  await other.close();
});
