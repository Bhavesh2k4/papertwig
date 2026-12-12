import { expect, type Page, test } from "@playwright/test";
import {
  FORMS,
  formIdOf,
  humanChecked,
  openNewProject,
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

// Phase 4 slice 5: once confirmed, the emailed link is the person's status page: their
// place, their own `?ref=` link to copy and share, and how their referrals are doing. The
// jobs Worker does not run under e2e, so one SQL statement stands in for the positions job
// (same ranking: join_seq minus boost times counted referrals, then join_seq).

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

test("the confirmed link shows the place, the own link, shares and referrals", async ({
  page,
  context,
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
  await publish(page);

  const host = `http://${project}.localhost:4302`;
  const join = async (url: string, email: string) => {
    const visitor = await visit(context, url, PHONE);
    await visitor.getByLabel("What's your email?").fill(email);
    await visitor.getByRole("button", { name: "Next" }).click();
    await humanChecked(visitor);
    await visitor.getByRole("button", { name: "Submit" }).click();
    await expect(visitor.getByRole("heading", { name: "You're on the waitlist!" })).toBeVisible();
    await visitor.close();
  };
  const confirmed = async (email: string) => {
    const link = await sealedLinkFor("waitlist.verify_email", email);
    const reader = await context.newPage();
    await reader.setViewportSize(PHONE);
    await reader.goto(link);
    await reader.getByRole("button", { name: "Confirm my email" }).click();
    await expect(reader.getByText("Thanks for confirming your email.")).toBeVisible();
    return { reader, link };
  };

  // Ada confirms: no place yet (the job has not run), her own link, nobody invited yet.
  const ada = uniqueEmail("ada");
  await join(`${host}/launch`, ada);
  const { reader, link: adaLink } = await confirmed(ada);
  await expect(reader.getByRole("heading", { level: 1, name: "You're on the list" })).toBeVisible();
  await expect(
    reader.getByText("We're working out your place on the Launch waitlist"),
  ).toBeVisible();
  await expect(reader.getByText("No friends have joined through your link yet.")).toBeVisible();
  await expect(
    reader.getByText("Each friend who joins and confirms moves you up 5 places."),
  ).toBeVisible();
  const [row] = await query<{ code: string }>(
    "select ref_code as code from waitlist_entry where form_id = $1",
    [formId],
  );
  const own = `${host}/launch?ref=${row?.code}`;
  await expect(reader.getByRole("textbox", { name: "Your link" })).toHaveValue(own);
  await expect(reader.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(reader.locator('meta[name="referrer"]')).toHaveAttribute("content", "strict-origin");
  await noSidewaysScroll(reader);
  await reader.screenshot({ path: "test-results/waitlist-status-new-390.png", fullPage: true });

  // Copy by keyboard; the share links carry the own link, encoded, and leak no referrer.
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: host });
  await reader.getByRole("button", { name: "Copy link" }).focus();
  await reader.keyboard.press("Enter");
  await expect(reader.getByText("Link copied.")).toBeVisible();
  expect(await reader.evaluate(() => navigator.clipboard.readText())).toBe(own);
  const share = reader.getByRole("navigation", { name: "Share your link" });
  const x = share.getByRole("link", { name: /^Share on X/ });
  expect(await x.getAttribute("href")).toContain(encodeURIComponent(own));
  await expect(x).toHaveAttribute("rel", "noopener noreferrer");
  for (const name of [/^Share on LinkedIn/, /^Share on Facebook/, /^Share on WhatsApp/])
    await expect(share.getByRole("link", { name })).toBeVisible();
  await expect(share.getByRole("link", { name: "Share by email" })).toHaveAttribute(
    "href",
    /^mailto:\?subject=/,
  );

  // Bo joins through Ada's link and confirms; Cy joins through it but has not confirmed.
  const bo = uniqueEmail("bo");
  await join(own, bo);
  const { reader: boReader, link: boLink } = await confirmed(bo);
  await join(own, uniqueEmail("cy"));
  await placeEveryone(formId);

  await reader.goto(adaLink);
  await expect(reader.getByRole("heading", { level: 1, name: "You're #1" })).toBeVisible();
  await expect(reader.getByText("That's your place on the Launch waitlist.")).toBeVisible();
  await expect(
    reader.getByText("1 friend joined through your link: you moved up 5 places."),
  ).toBeVisible();
  await expect(reader.getByText("1 friend joined but hasn't confirmed yet.")).toBeVisible();
  await noSidewaysScroll(reader);
  await reader.screenshot({ path: "test-results/waitlist-status-placed-390.png", fullPage: true });
  await reader.setViewportSize({ width: 1440, height: 900 });
  await noSidewaysScroll(reader);
  await reader.screenshot({ path: "test-results/waitlist-status-placed-1440.png", fullPage: true });

  await boReader.goto(boLink);
  await expect(boReader.getByRole("heading", { level: 1, name: "You're #2" })).toBeVisible();

  // Unpublished: the place stays, the link to share goes.
  await query("update form set status = 'draft', published_version_id = null where id = $1", [
    formId,
  ]);
  await reader.goto(adaLink);
  await expect(reader.getByRole("heading", { level: 1, name: "You're #1" })).toBeVisible();
  await expect(reader.getByText("isn't taking new signups right now")).toBeVisible();
  await expect(reader.getByRole("textbox", { name: "Your link" })).toHaveCount(0);
});
