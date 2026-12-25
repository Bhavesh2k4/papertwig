import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import {
  FORMS,
  formIdOf,
  humanChecked,
  newForm,
  openNewProject,
  openNewWaitlist,
  openTab,
  PHONE,
  projectAddress,
  projectName,
  publish,
  query,
  signIn,
  visit,
} from "./form-helpers";
import { app, sealedLinkFor, uniqueEmail } from "./sign-in-helpers";

// Phase 4 slice 6, rebuilt 2026-12-25: the owner's Waitlist tab. Counts, everyone in the order
// they get in with who invited them, one person opened, search, who gets in first, Remove (by
// keyboard, through its dialog, with or without the people they invited) and the CSV export,
// with a name that would run as a formula. The jobs Worker does not run under e2e, so one SQL statement
// stands in for the positions job, as in waitlist-status.spec.ts.

// Dates show in the reader's zone, not UTC.
const ZONE = "Asia/Kolkata";
test.use({ timezoneId: ZONE });

const placeEveryone = (formId: string) =>
  query(
    `update waitlist_entry e set position = r.p
     from (
       select c.id, row_number() over (
         order by case when w.referral_boost = 0 then 0 else -1 end * (
           select count(*) from waitlist_entry i
           where i.form_id = c.form_id and i.referred_by = c.id
             and i.referral_counted_at is not null
         ), c.join_seq
       ) as p
       from waitlist_entry c join waitlist w on w.form_id = c.form_id
       where c.form_id = $1 and c.verified_at is not null
     ) r
     where e.id = r.id`,
    [formId],
  );

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);
}

const FORMULA = '=HYPERLINK("http://x.test")';
/** `s` matched literally inside a RegExp. */
const lit = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

test("the owner sees the list, searches, picks the order, removes people and exports CSV", async ({
  page,
  context,
  browser,
}) => {
  await signIn(page);
  const project = `e2e-${crypto.randomUUID().slice(0, 8)}`;
  await page.goto(`${app}/dashboard/projects`);
  await openNewProject(page);
  await projectName(page).fill("Site");
  await projectAddress(page).fill(project);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/projects/${project}`);
  const dialog = await openNewWaitlist(page, project);
  await dialog.getByLabel("Name", { exact: true }).fill("Launch");
  await dialog.getByRole("button", { name: "Create waitlist" }).click();
  await expect(page).toHaveURL(new RegExp(`^${FORMS}/[0-9a-f-]{36}$`));
  const formId = formIdOf(page.url());
  const waitlistUrl = `${FORMS}/${formId}/waitlist`;
  await publish(page);

  // Empty: no export yet, a way to share.
  await openTab(page, "Waitlist");
  await expect(page).toHaveURL(waitlistUrl);
  await expect(page.getByRole("heading", { name: "No one has joined yet" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Export CSV" })).toHaveCount(0);
  await expect(page.getByLabel("Find an email")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Share the waitlist" })).toHaveAttribute(
    "href",
    `/dashboard/forms/${formId}?tab=share`,
  );

  const host = `http://${project}.localhost:4302`;
  const join = async (url: string, email: string, name = "") => {
    const visitor = await visit(context, url, PHONE);
    await visitor.getByLabel("What's your email?").fill(email);
    await visitor.getByRole("button", { name: "Next" }).click();
    if (name) await visitor.getByLabel("What's your name?").fill(name);
    await humanChecked(visitor);
    await visitor.getByRole("button", { name: "Submit" }).click();
    await expect(visitor.getByRole("heading", { name: "You're on the waitlist!" })).toBeVisible();
    await visitor.close();
  };
  const confirm = async (email: string) => {
    const reader = await context.newPage();
    await reader.goto(await sealedLinkFor("waitlist.verify_email", email)); // opening the link confirms (2026-12-13)
    await expect(reader.getByText("Thanks for confirming your email.")).toBeVisible();
    await reader.close();
  };

  // Ada (her name would run as a formula) confirms; Bo joins through her link and
  // confirms; Cy joins through it and has not confirmed.
  const ada = uniqueEmail("ada");
  const bo = uniqueEmail("bo");
  const cy = uniqueEmail("cy");
  await join(`${host}/launch`, ada, FORMULA);
  await confirm(ada);
  const [adaRow] = await query<{ code: string }>(
    "select ref_code as code from waitlist_entry where form_id = $1",
    [formId],
  );
  const own = `${host}/launch?ref=${adaRow?.code}`;
  await join(own, bo, "Bo");
  await confirm(bo);
  await join(own, cy);
  await placeEveryone(formId);

  await page.goto(waitlistUrl);
  await expect(page.locator("dl").first()).toHaveText("confirmed2to confirm1");
  // Each row's own button, named by all it shows.
  const rows = page.locator("ol > li > button");
  await expect(rows).toHaveCount(3);
  const today = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: ZONE,
  }).format(new Date());
  await expect(rows.nth(0)).toHaveText(new RegExp(`^1${lit(ada)}${today}1friend$`));
  await expect(rows.nth(1)).toHaveText(new RegExp(`^2${lit(bo)}${today} · via ${lit(ada)}$`));
  await expect(rows.nth(2)).toContainText(`No place yet${cy}`);
  await expect(page.getByRole("heading", { name: "To confirm" })).toBeVisible();
  // The first is open; opening Bo shows who invited him, and that opens Ada again.
  const invited = page.locator("dd ul").filter({ visible: true });
  await expect(invited).toContainText(`${bo}#2`);
  await expect(invited).toContainText(`${cy}To confirm`);
  await rows.nth(1).click();
  await expect(rows.nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(invited).toHaveCount(0);
  await page.getByRole("button", { name: ada, exact: true }).filter({ visible: true }).click();
  await expect(rows.nth(0)).toHaveAttribute("aria-pressed", "true");

  // Search by part of an email, in any case; the way back shows everyone.
  await page.getByLabel("Find an email").fill(bo.slice(0, 12).toUpperCase());
  await page.keyboard.press("Enter");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(`2${bo}`);
  await page.getByLabel("Find an email").fill("nobody");
  await page.keyboard.press("Enter");
  await expect(page.getByText("No one matches “nobody”.")).toBeVisible();
  await page.getByRole("link", { name: "Show everyone" }).first().click();
  await expect(rows).toHaveCount(3);

  // Who gets in first: saved at once, and still so after a reload.
  const order = page.getByRole("group", { name: "Who gets in first" });
  await expect(order.getByRole("button", { name: "Most friends" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const boost = async () =>
    (await query("select referral_boost from waitlist where form_id = $1", [formId]))[0];
  for (const [name, stored] of [
    ["First come", 0],
    ["Most friends", 5],
  ] as const) {
    await order.getByRole("button", { name }).click();
    await expect.poll(boost).toEqual({ referral_boost: stored });
    await page.reload();
    await expect(order.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
  }
  await noSidewaysScroll(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: "test-results/waitlist-owner-1440.png", fullPage: true });

  // The CSV: one row each, in order, the name escaped, no-store.
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Export CSV" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^waitlist-launch-\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = await readFile(await download.path(), "utf8");
  expect(csv.startsWith("﻿Email,Status,Place,")).toBe(true);
  const lines = csv.trimEnd().split("\r\n");
  expect(lines).toHaveLength(4);
  expect(lines[1]).toMatch(
    new RegExp(`^${lit(ada)},Confirmed,1,.*,"'=HYPERLINK\\(""http://x.test""\\)"$`),
  );
  expect(lines[2]).toMatch(new RegExp(`^${lit(bo)},Confirmed,2,.*,${lit(ada)},0,0,Bo$`));
  expect(lines[3]).toMatch(new RegExp(`^${lit(cy)},To confirm,,.*,${lit(ada)},0,0,$`));
  const res = await page.request.get(`${waitlistUrl}/export`);
  expect(res.headers()["content-type"]).toBe("text/csv; charset=utf-8");
  expect(res.headers()["cache-control"]).toBe("no-store");
  expect(res.headers()["x-content-type-options"]).toBe("nosniff");

  // Remove Bo by keyboard: open him, the dialog, then the list says so and Bo is gone, with
  // the response; Ada's referral no longer counts.
  await page.setViewportSize(PHONE);
  await rows.nth(1).focus();
  await page.keyboard.press("Enter");
  await page
    .getByRole("button", { name: `Remove ${bo}` })
    .filter({ visible: true })
    .focus();
  await page.keyboard.press("Enter");
  const confirmRemove = page.getByRole("dialog", { name: `Remove ${bo}?` });
  await expect(confirmRemove).toBeVisible();
  await expect(confirmRemove.getByRole("checkbox")).toHaveCount(0); // he invited nobody
  await noSidewaysScroll(page);
  await confirmRemove.getByRole("button", { name: "Remove" }).focus();
  await page.keyboard.press("Enter");
  const said = page.getByRole("status").filter({ hasText: "Places update in a minute." });
  await expect(said).toContainText("Removed.");
  await expect(page).toHaveURL(`${waitlistUrl}?removed=1`);
  await expect(rows).toHaveCount(2);
  await expect(page.locator("ol").first()).not.toContainText(bo);
  await expect(rows.nth(0)).toHaveText(new RegExp(`^1${lit(ada)}${today}$`));
  expect(
    await query("select 1 from submission where form_id = $1 and email = $2", [formId, bo]),
  ).toEqual([]);
  await noSidewaysScroll(page);
  await page.screenshot({ path: "test-results/waitlist-owner-390.png", fullPage: true });

  // Ada brought Cy: the box naming Cy starts unticked; ticked, both go.
  await page
    .getByRole("button", { name: `Remove ${ada}` })
    .filter({ visible: true })
    .click();
  const both = page.getByRole("dialog", { name: `Remove ${ada}?` });
  const also = both.getByRole("checkbox", { name: /^Also remove the friend they invited/ });
  await expect(also).not.toBeChecked();
  await expect(both).toContainText(cy);
  await page.screenshot({ path: "test-results/waitlist-owner-remove-390.png" });
  await also.click();
  await both.getByRole("button", { name: "Remove" }).click();
  await expect(said).toContainText("2 people removed.");
  await expect(page.getByRole("heading", { name: "No one has joined yet" })).toBeVisible();
  expect(await query("select 1 from submission where form_id = $1", [formId])).toEqual([]);

  // Another workspace gets a 404 for both the page and the export.
  const other = await browser.newContext();
  const pageB = await other.newPage();
  await signIn(pageB);
  expect((await pageB.request.get(`${waitlistUrl}/export`)).status()).toBe(404);
  // A soft 404 (the loading boundary has started streaming; form-builder.spec).
  await pageB.goto(waitlistUrl);
  await expect(pageB.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(pageB.getByText(ada)).toHaveCount(0);
  await other.close();
});

test("a plain form has no Waitlist tab, page or export", async ({ page }) => {
  await signIn(page);
  const { formUrl } = await newForm(page, "Contact");
  const nav = page.getByRole("navigation", { name: "Form" });
  await expect(nav.getByRole("link", { name: "Responses" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Waitlist" })).toHaveCount(0);
  expect((await page.request.get(`${formUrl}/waitlist/export`)).status()).toBe(404);
  await page.goto(`${formUrl}/waitlist`);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});
