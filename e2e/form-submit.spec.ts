import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { addQuestion, newForm, PDF, publish, query, signIn } from "./form-helpers";
import { uniqueIp } from "./sign-in-helpers";

// Phase 3 slice 7: a visitor submits a published form. The local build uses Cloudflare's
// always-pass Turnstile test keys (secrets/.env), so the widget loads from Cloudflare and
// passes by itself; the server still calls siteverify.

const PHONE = { width: 390, height: 844 };

type Row = { id: string; status: string; version_id: string; answers: Record<string, unknown> };

/** The form's id from its builder URL. */
const formIdOf = (formUrl: string) => formUrl.split("/").pop() ?? "";

async function rowsOf(formId: string): Promise<Row[]> {
  return query<Row>(
    "select id, status, version_id, answers from submission where form_id = $1 order by created_at",
    [formId],
  );
}

/** A visitor's page from its own address (rate limits are per address), once hydrated. */
async function visit(context: BrowserContext, url: string, size?: typeof PHONE): Promise<Page> {
  const visitor = await context.newPage();
  // Only to the form's host: Cloudflare's own Turnstile requests must not carry it.
  const ip = uniqueIp();
  await visitor.route(`${new URL(url).origin}/**`, (route) =>
    route.continue({ headers: { ...route.request().headers(), "cf-connecting-ip": ip } }),
  );
  if (size) await visitor.setViewportSize(size);
  await visitor.goto(url);
  // Until React runs, the form ignores input (FormRenderer's data-ready).
  await expect(visitor.locator("form[data-ready]")).toBeVisible();
  return visitor;
}

/** Waits until Turnstile has put its token in the page (the test key passes at once). */
async function humanChecked(visitor: Page): Promise<void> {
  await expect(visitor.locator("input[name=cf-turnstile-response]")).toHaveValue(/.+/, {
    timeout: 15_000,
  });
}

test("a visitor submits on a phone; a double click and a replay store one response", async ({
  page,
  context,
}) => {
  await signIn(page);
  const { host, formUrl } = await newForm(page, "Apply");
  await addQuestion(page, "File upload", "Your CV");
  await addQuestion(page, "Short text", "Your name");
  await publish(page);
  const formId = formIdOf(formUrl);

  const visitor = await visit(context, `${host}/apply`, PHONE);
  await visitor
    .getByLabel("Your CV")
    .setInputFiles({ name: "cv.pdf", mimeType: "application/pdf", buffer: PDF });
  await expect(visitor.getByRole("button", { name: "Remove cv.pdf" })).toBeVisible();
  await visitor.getByRole("button", { name: "Next" }).click();
  await visitor.getByLabel("Your name").fill("Ada");
  await humanChecked(visitor);

  const sent = visitor.waitForRequest((r) => r.url().startsWith(`${host}/submit?`));
  await visitor.getByRole("button", { name: "Submit" }).dblclick();
  const request = await sent;
  await expect(visitor.getByRole("heading", { name: "Thank you" })).toBeVisible();
  const width = await visitor.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(PHONE.width);

  const [version] = await query<{ id: string }>(
    "select published_version_id as id from form where id = $1",
    [formId],
  );
  const rows = await rowsOf(formId);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ status: "accepted", version_id: version?.id });
  expect(rows[0]?.answers).toMatchObject({ q2: "Ada" });
  const files = await query<{ submission_id: string | null }>(
    "select submission_id from upload where form_id = $1",
    [formId],
  );
  expect(files).toEqual([{ submission_id: rows[0]?.id }]);

  // The same body again (a retry after a lost reply): success, nothing new stored.
  const replay = await visitor.request.post(request.url(), {
    data: request.postData() ?? "",
    headers: { "content-type": "application/json", origin: host },
  });
  expect(replay.status()).toBe(200);
  expect(await replay.json()).toEqual({ ok: true });
  expect(await rowsOf(formId)).toHaveLength(1);
  const [usage] = await query<{ count: number }>(
    "select count from usage_counter where metric = 'responses' and workspace_id = (select workspace_id from form where id = $1)",
    [formId],
  );
  expect(usage?.count).toBe(1);

  // Another site cannot post a response through a visitor's browser.
  const foreign = await visitor.request.post(request.url(), {
    data: request.postData() ?? "",
    headers: { "content-type": "application/json", origin: "http://evil.localhost:4302" },
  });
  expect(foreign.status()).toBe(403);
});

test("past the monthly cap a response is kept and hidden; the visitor sees success", async ({
  page,
  context,
}) => {
  await signIn(page);
  const { host, formUrl } = await newForm(page, "Feedback");
  await addQuestion(page, "Short text", "Comment");
  await publish(page);
  const formId = formIdOf(formUrl);
  // The Free plan's 1,000 responses this month are used up.
  await query(
    `insert into usage_counter (workspace_id, metric, period, count)
     select workspace_id, 'responses', to_char(now() at time zone 'utc', 'YYYY-MM'), 1000
     from form where id = $1`,
    [formId],
  );

  const visitor = await visit(context, `${host}/feedback`);
  await visitor.getByLabel("Comment").fill("Great");
  await humanChecked(visitor);
  await visitor.getByRole("button", { name: "Submit" }).click();
  await expect(visitor.getByRole("heading", { name: "Thank you" })).toBeVisible();
  expect((await rowsOf(formId)).map((r) => r.status)).toEqual(["over_quota"]);
});

test("a filled honeypot is stored as spam and not counted", async ({ page, context }) => {
  await signIn(page);
  const { host, formUrl } = await newForm(page, "Contact");
  await addQuestion(page, "Short text", "Message");
  await publish(page);
  const formId = formIdOf(formUrl);

  const visitor = await visit(context, `${host}/contact`);
  await visitor.getByLabel("Message").fill("Buy now");
  // People never see this input; a bot filling every field does.
  await visitor.locator("input[name=website]").fill("https://spam.example", { force: true });
  await humanChecked(visitor);
  await visitor.getByRole("button", { name: "Submit" }).click();
  await expect(visitor.getByRole("heading", { name: "Thank you" })).toBeVisible();
  expect((await rowsOf(formId)).map((r) => r.status)).toEqual(["spam"]);
  const usage = await query(
    "select count from usage_counter where metric = 'responses' and workspace_id = (select workspace_id from form where id = $1)",
    [formId],
  );
  expect(usage).toEqual([]);
});
