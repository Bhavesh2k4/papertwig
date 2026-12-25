import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import {
  addQuestion,
  formIdOf,
  humanChecked,
  newForm,
  PHONE,
  publish,
  query,
  signIn,
  visit,
} from "./form-helpers";

// Phase 5 slice 3: a form's Inbox as CSV, streamed in batches of 500, oldest first, with a
// formula answer escaped. 1,200 responses are added through SQL (three batches); one comes
// through the form itself.

const FORMULA = '=HYPERLINK("http://x.test")';
const SEEDED = 1200;

test("the Inbox downloads as one CSV across batches, formula-safe", async ({
  page,
  context,
  browser,
}) => {
  test.slow();
  await signIn(page);
  const { host, formUrl } = await newForm(page, "Contact");
  await addQuestion(page, "Short text", "Your name");
  await publish(page);
  const formId = formIdOf(formUrl);
  const responsesUrl = `${formUrl}/responses`;

  // No responses: nothing to export.
  await page.goto(responsesUrl);
  await expect(page.getByText("No responses yet")).toBeVisible();
  await expect(page.getByRole("link", { name: "Export CSV" })).toHaveCount(0);

  // Older responses straight into the database, one in Spam; then one through the form.
  await query(
    `insert into submission (id, workspace_id, created_at, form_id, version_id, answers, hidden,
       status, counted, alerted_at)
     select gen_random_uuid(), f.workspace_id,
       now() - interval '1 hour' + g * interval '1 millisecond', f.id, f.published_version_id,
       jsonb_build_object('q1', 'R' || g), '{}', case when g = 0 then 'spam' else 'accepted' end,
       true, now()
     from form f, generate_series(0, $2::int) g where f.id = $1`,
    [formId, SEEDED],
  );
  const visitor = await visit(context, `${host}/contact`);
  await visitor.getByLabel("Your name").fill(FORMULA);
  await humanChecked(visitor);
  await visitor.getByRole("button", { name: "Submit" }).click();
  await expect(visitor.getByRole("heading", { name: "Thank you" })).toBeVisible();
  await visitor.close();

  // The button is on the Inbox only, and not while searching.
  await page.goto(`${responsesUrl}?view=spam`);
  await expect(page.getByRole("link", { name: "Export CSV" })).toHaveCount(0);
  await page.goto(`${responsesUrl}?q=R1`);
  await expect(page.getByRole("link", { name: "Export CSV" })).toHaveCount(0);
  await page.setViewportSize(PHONE);
  await page.goto(responsesUrl);
  await page.screenshot({ path: "test-results/response-export-390.png" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: "test-results/response-export-1440.png" });

  // 25 a page.
  const people = page.getByRole("list", { name: "Responses" }).getByRole("link");
  const pages = page.getByRole("navigation", { name: "Pages" });
  await expect(people).toHaveCount(25);
  await expect(pages).toContainText(/^1–25 of 1,\d{3}/);
  await pages.getByRole("link", { name: "Next" }).click();
  await expect(pages).toContainText(/^26–50 of 1,\d{3}/);
  await expect(people).toHaveCount(25);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Export CSV" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^responses-contact-\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = await readFile(await download.path(), "utf8");
  expect(csv.startsWith("﻿Submitted (UTC),Response ID,Your name\r\n")).toBe(true);
  const lines = csv.slice(1).trimEnd().split("\r\n");
  // The header, 1,200 accepted (the one in Spam left out), then the form's own.
  expect(lines).toHaveLength(1 + SEEDED + 1);
  const names = lines.slice(1).map((l) => l.split(",").slice(2).join(","));
  expect(names.slice(0, SEEDED)).toEqual(Array.from({ length: SEEDED }, (_, i) => `R${i + 1}`));
  expect(names.at(-1)).toBe(`"'=HYPERLINK(""http://x.test"")"`);
  expect(new Set(lines.slice(1).map((l) => l.split(",")[1])).size).toBe(SEEDED + 1);

  const res = await page.request.get(`${responsesUrl}/export`);
  expect(res.headers()["content-type"]).toBe("text/csv; charset=utf-8");
  expect(res.headers()["cache-control"]).toBe("no-store");
  expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  // Streamed, not built whole first: no length is known when the headers go out.
  expect(res.headers()["content-length"]).toBeUndefined();

  // Another workspace gets a 404; signed out, sign in first.
  const other = await browser.newPage();
  await signIn(other);
  expect((await other.request.get(`${responsesUrl}/export`)).status()).toBe(404);
  await other.close();
  const signedOut = await browser.newContext();
  const out = await signedOut.request.get(`${responsesUrl}/export`, { maxRedirects: 0 });
  expect(out.headers().location).toMatch(/\/sign-in$/);
  await signedOut.close();
});
