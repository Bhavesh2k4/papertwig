import { expect, test } from "@playwright/test";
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

// Phase 3 slice 7: a visitor submits a published form. The local build uses Cloudflare's
// always-pass Turnstile test keys (secrets/.env), so the widget loads from Cloudflare and
// passes by itself; the server still calls siteverify.

type Row = { id: string; status: string; version_id: string; answers: Record<string, unknown> };

// Slice 9: a response waits for the owners' daily summary (alerted_at null) unless it is
// spam or hidden; submitting writes no outbox row (the summary's jobs come from the jobs
// Worker's daily task). Each test signs in as a new user, so the workspace is its own.
// Spam and responses past the monthly cap: form-responses.spec.ts end to end, and
// submission.db.test.ts and response-digest.db.test.ts for what is stored and summarised.
async function summaryStateOf(formId: string) {
  const waiting = await query(
    "select id from submission where form_id = $1 and alerted_at is null",
    [formId],
  );
  const jobs = await query(
    "select id from outbox where workspace_id = (select workspace_id from form where id = $1) and topic = 'workspace.response_digest'",
    [formId],
  );
  return { waiting: waiting.length, jobs: jobs.length };
}

async function rowsOf(formId: string): Promise<Row[]> {
  return query<Row>(
    "select id, status, version_id, answers from submission where form_id = $1 order by created_at",
    [formId],
  );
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
  expect(await summaryStateOf(formId)).toEqual({ waiting: 1, jobs: 0 });

  // Another site cannot post a response through a visitor's browser.
  const foreign = await visitor.request.post(request.url(), {
    data: request.postData() ?? "",
    headers: { "content-type": "application/json", origin: "http://evil.localhost:4302" },
  });
  expect(foreign.status()).toBe(403);
});
