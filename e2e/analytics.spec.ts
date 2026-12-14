import { expect, type Page, type Request, test } from "@playwright/test";
import {
  addQuestion,
  formIdOf,
  humanChecked,
  newForm,
  openTab,
  PHONE,
  publish,
  query,
  signIn,
  visit,
} from "./form-helpers";

// Phase 5 slice 7: form analytics. Locally the pages Worker's Analytics Engine dataset
// writes nowhere and the jobs Worker cannot query one, so these check what the browser
// sends, the owner's cookie, and the Analytics tab from stats_daily rows put in with SQL.
// That the server drops the owner's events, and the rollup itself, are unit tests.

type Sent = { form: string; kind: string; questions?: string[] };

/** Every event the page sends to its host's /api/events, in order, and their replies. */
function events(page: Page, host: string) {
  const sent: Sent[] = [];
  const statuses: number[] = [];
  const seen = new Set<Request>();
  page.on("request", (r: Request) => {
    if (r.url() !== `${host}/api/events`) return;
    seen.add(r);
    sent.push(r.postDataJSON() as Sent);
  });
  page.on("response", (r) => {
    if (seen.has(r.request())) statuses.push(r.status());
  });
  return { sent, statuses };
}

test("the live page reports its funnel; the preview reports nothing", async ({ page, context }) => {
  await signIn(page);
  const { host } = await newForm(page, "Survey");
  await addQuestion(page, "Short text", "Your name");
  await addQuestion(page, "Short text", "Your city");
  await publish(page);

  // The builder's preview sends nothing, even when answered and moved on.
  const fromApp: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/events")) fromApp.push(r.url());
  });
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Your name").fill("Preview person");
  await dialog.getByRole("button", { name: "Next" }).click();
  await expect(dialog.getByRole("progressbar", { name: "Question 2 of 2" })).toBeVisible();
  await page.keyboard.press("Escape");

  const visitor = await visit(context, `${host}/survey`, PHONE);
  const { sent, statuses } = events(visitor, host);
  // Events sent before the listener (the first view and seen) are checked from a reload.
  await visitor.reload();
  await expect(visitor.locator("form[data-ready]")).toBeVisible();
  await expect.poll(() => sent.map((e) => e.kind).sort()).toEqual(["seen", "view"]);
  expect(sent).toContainEqual({ form: "survey", kind: "view" });
  expect(sent).toContainEqual({ form: "survey", kind: "seen", questions: ["q1"] });

  await visitor.getByLabel("Your name").fill("Ada");
  await visitor.getByLabel("Your name").fill("Ada L"); // a second answer is not a second start
  await visitor.getByRole("button", { name: "Next" }).click();
  await visitor.getByLabel("Your city").fill("London");
  await humanChecked(visitor);
  await visitor.getByRole("button", { name: "Submit" }).click();
  await expect(visitor.getByRole("heading", { name: "Thank you" })).toBeVisible();

  await expect.poll(() => sent.length).toBe(6);
  expect(sent.slice(2)).toEqual([
    { form: "survey", kind: "start" },
    { form: "survey", kind: "passed", questions: ["q1"] },
    { form: "survey", kind: "seen", questions: ["q2"] },
    { form: "survey", kind: "passed", questions: ["q2"] },
  ]);
  await expect.poll(() => statuses.length).toBe(6);
  expect(new Set(statuses)).toEqual(new Set([204]));
  expect(fromApp).toEqual([]);
});

test("the owner's link opens the live page and marks this browser as the owner's", async ({
  page,
  context,
}) => {
  await signIn(page);
  const { host } = await newForm(page, "Mine");
  await addQuestion(page, "Short text", "Your name");
  await publish(page);
  await openTab(page, "Share");

  const [opened] = await Promise.all([
    context.waitForEvent("page"),
    page.getByRole("link", { name: /^Open the form/ }).click(),
  ]);
  // Lands on the clean address: the signature never stays in the address bar.
  await expect(opened).toHaveURL(`${host}/mine`);
  await expect(opened.getByLabel("Your name")).toBeVisible();
  const cookies = await context.cookies(host);
  const self = cookies.find((c) => c.name === "pt_self");
  expect(self).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });
  expect(self?.domain).toBe(new URL(host).hostname); // this project's host only

  // A made-up or tampered link only redirects.
  const forged = await opened.request.get(
    `${host}/api/self?form=mine&expires=9999999999&sig=${"A".repeat(43)}`,
    { maxRedirects: 0 },
  );
  expect(forged.status()).toBe(303);
  expect(forged.headers().location).toBe("/mine");
  expect(forged.headers()["set-cookie"]).toBeUndefined();
  // As sent, after the proxy's own headers: the signed link is never a referrer.
  expect(forged.headers()["referrer-policy"]).toBe("no-referrer");
  const offsite = await opened.request.get(
    `${host}/api/self?form=${encodeURIComponent("//evil.example")}`,
    {
      maxRedirects: 0,
    },
  );
  expect(offsite.status()).toBe(404);
});

const today = () => new Date().toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

async function addStats(formId: string, day: string, counts: Record<string, unknown>) {
  await query(
    `insert into stats_daily (workspace_id, resource_type, resource_id, day, views, starts, completions, questions)
     select workspace_id, 'form', id, $2, $3, $4, $5, $6 from form where id = $1`,
    [
      formId,
      day,
      counts.views,
      counts.starts,
      counts.completions,
      JSON.stringify(counts.questions),
    ],
  );
}

/** The figure under a label in the totals (its first <dd>). */
const figure = (page: Page, label: string) =>
  page.locator(`dl div:has(> dt:text-is("${label}")) > dd`).first();

test("the Analytics tab shows the funnel for 7, 30 or 90 days", async ({ page }) => {
  await signIn(page);
  const { formUrl } = await newForm(page, "Report");
  await addQuestion(page, "Short text", "Your name");
  await addQuestion(page, "Short text", "Your city");
  const formId = formIdOf(formUrl);

  await openTab(page, "Analytics");
  await expect(page).toHaveURL(`${formUrl}/analytics`);
  await expect(page.getByRole("heading", { name: "Not published yet" })).toBeVisible();

  await page.goto(formUrl);
  await publish(page);
  await page.goto(`${formUrl}/analytics`);
  await expect(page.getByRole("heading", { name: "No visits yet" })).toBeVisible();

  await addStats(formId, today(), {
    views: 8,
    starts: 5,
    completions: 2,
    questions: {
      q1: { seen: 5, passed: 4 },
      q2: { seen: 4, passed: 2 },
      gone: { seen: 3, passed: 0 },
    },
  });
  await addStats(formId, daysAgo(40), {
    views: 100,
    starts: 50,
    completions: 25,
    questions: { q1: { seen: 50, passed: 50 } },
  });

  await page.reload();
  await expect(page.locator('nav[aria-label="Period"] [aria-current="page"]')).toHaveText(
    "30 days",
  );
  await expect(figure(page, "Views")).toHaveText("8");
  await expect(figure(page, "Starts")).toHaveText("5");
  await expect(figure(page, "Completions")).toHaveText("2");
  await expect(figure(page, "Completion rate")).toHaveText("40%");
  const table = page.getByRole("table", { name: "Drop-off by question" });
  const rows = table.getByRole("row");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(1)).toContainText("Your name");
  await expect(rows.nth(1)).toContainText("1 · 20%");
  await expect(rows.nth(2)).toContainText("Your city");
  await expect(rows.nth(2)).toContainText("2 · 50%");
  await expect(rows.nth(3)).toContainText("Removed question");
  await expect(rows.nth(3)).toContainText("3 · 100%");

  // 90 days, by keyboard: the older day counts too.
  const ninety = page.getByRole("link", { name: "90 days" });
  await page.getByRole("link", { name: "30 days" }).focus();
  await page.keyboard.press("Tab");
  await expect(ninety).toBeFocused();
  expect(await ninety.evaluate((e) => getComputedStyle(e).boxShadow)).not.toBe("none");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${formUrl}/analytics?days=90`);
  await expect(figure(page, "Views")).toHaveText("108");
  await expect(figure(page, "Completion rate")).toHaveText("49%");
  await expect(rows.nth(1)).toContainText("1 · 2%");

  await page.getByRole("link", { name: "7 days" }).click();
  await expect(page).toHaveURL(`${formUrl}/analytics?days=7`);
  await expect(figure(page, "Views")).toHaveText("8");

  for (const size of [PHONE, { width: 1440, height: 900 }]) {
    await page.setViewportSize(size);
    await expect(table).toBeVisible();
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width).toBeLessThanOrEqual(size.width);
  }
});
