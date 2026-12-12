import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import {
  FORMS,
  formIdOf,
  humanChecked,
  newForm,
  openNewProject,
  openTab,
  openWith,
  PHONE,
  projectAddress,
  projectName,
  publish,
  query,
  signIn,
  visit,
} from "./form-helpers";
import { app, sealedLinkFor, uniqueEmail } from "./sign-in-helpers";

// Phase 4 slice 6: the owner's Waitlist tab. Counts, top referrers, everyone in the order
// they get in, Remove (by keyboard, through its dialog) and the CSV export, with a name
// that would run as a formula. The jobs Worker does not run under e2e, so one SQL statement
// stands in for the positions job, as in waitlist-status.spec.ts.

const placeEveryone = (formId: string) =>
  query(
    `update waitlist_entry e set position = r.p
     from (
       select c.id, row_number() over (
         order by c.join_seq - w.referral_boost * (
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

test("the owner sees the list and top referrers, removes someone and exports CSV", async ({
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
  await expect(page.getByRole("table", { name: "Projects" })).toContainText(project);
  await page.goto(FORMS);
  const dialog = page.getByRole("dialog", { name: "New form" });
  await openWith(page.getByRole("button", { name: /^Waitlist/ }), dialog);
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
    await reader.goto(await sealedLinkFor("waitlist.verify_email", email));
    await reader.getByRole("button", { name: "Confirm my email" }).click();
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
  await expect(page.locator("dl")).toHaveText("Joined3Confirmed2To confirm1");
  await expect(
    page.getByText(
      "Each friend who joins through a member's link and confirms moves that member up 5 places.",
    ),
  ).toBeVisible();
  const leaders = page.getByRole("table", { name: "Top referrers" });
  await expect(leaders.getByRole("row")).toHaveCount(2);
  await expect(leaders.getByRole("row").nth(1)).toHaveText(new RegExp(`^1${lit(ada)}11$`));
  const people = page.getByRole("table", { name: "Everyone, in the order they get in" });
  const rows = people.getByRole("row");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(1)).toContainText(`1${ada}Confirmed`);
  await expect(rows.nth(1)).toContainText("1 (+1 to confirm)");
  await expect(rows.nth(2)).toContainText(`2${bo}Confirmed`);
  await expect(rows.nth(3)).toContainText(`Not placed yet${cy}To confirm`);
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

  // Remove Bo by keyboard: the dialog, then the list says so and Bo is gone, with the
  // response; Ada's referral no longer counts.
  await page.setViewportSize(PHONE);
  await page.getByRole("button", { name: `Remove ${bo}` }).focus();
  await page.keyboard.press("Enter");
  const confirmRemove = page.getByRole("dialog", { name: `Remove ${bo}?` });
  await expect(confirmRemove).toBeVisible();
  await noSidewaysScroll(page);
  await page.screenshot({ path: "test-results/waitlist-owner-remove-390.png" });
  await confirmRemove.getByRole("button", { name: "Remove" }).focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("status").filter({ hasText: "Removed from the waitlist." }),
  ).toBeVisible();
  await expect(page).toHaveURL(`${waitlistUrl}?removed=1`);
  await expect(rows).toHaveCount(3);
  await expect(people).not.toContainText(bo);
  await expect(leaders.getByRole("row").nth(1)).toHaveText(new RegExp(`^1${lit(ada)}01$`));
  expect(
    await query("select 1 from submission where form_id = $1 and email = $2", [formId, bo]),
  ).toEqual([]);
  await noSidewaysScroll(page);
  await page.screenshot({ path: "test-results/waitlist-owner-390.png", fullPage: true });

  // Another workspace gets a 404 for both the page and the export.
  const other = await browser.newContext();
  const pageB = await other.newPage();
  await signIn(pageB);
  expect((await pageB.request.get(`${waitlistUrl}/export`)).status()).toBe(404);
  // A soft 404 (the loading boundary has started streaming; form-builder.spec).
  await pageB.goto(waitlistUrl);
  await expect(pageB.getByRole("heading", { name: "Nothing's nested here." })).toBeVisible();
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
  await expect(page.getByRole("heading", { name: "Nothing's nested here." })).toBeVisible();
});
