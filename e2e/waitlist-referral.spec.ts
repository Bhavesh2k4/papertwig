import { expect, test } from "@playwright/test";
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

// Phase 4 slice 3: a visitor who joins through someone's `?ref=` link is attributed to
// them, and counts for them only once they confirm their email. Nobody sees their link yet
// (the slice 5 status page shows it), so the test reads the referrer's code from the
// database.

test("a join through a ref link counts for the referrer once confirmed", async ({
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
  };
  const rows = () =>
    query<{ email: string; code: string; referrer: string | null; counted: boolean }>(
      `select e.email_normalised as email, e.ref_code as code, r.email_normalised as referrer,
         e.referral_counted_at is not null as counted
       from waitlist_entry e left join waitlist_entry r on r.id = e.referred_by
       where e.form_id = $1 order by e.created_at`,
      [formId],
    );

  const ada = uniqueEmail("ada");
  await join(`${host}/launch`, ada);
  const code = (await rows())[0]?.code ?? "";
  expect(code).toMatch(/^[0-9a-hjkmnp-tv-z]{10}$/);

  // The code works however it is typed; the invitee does not count until confirmed.
  const bo = uniqueEmail("bo");
  await join(`${host}/launch?ref=${code.toUpperCase()}`, bo);
  expect((await rows())[1]).toMatchObject({ email: bo, referrer: ada, counted: false });

  const reader = await context.newPage();
  await reader.setViewportSize(PHONE);
  await reader.goto(await sealedLinkFor("waitlist.verify_email", bo));
  await reader.getByRole("button", { name: "Confirm my email" }).click();
  await expect(reader.getByRole("heading", { name: "You're confirmed" })).toBeVisible();
  expect((await rows())[1]).toMatchObject({ email: bo, referrer: ada, counted: true });

  // A code that names nobody joins like no code at all.
  const cy = uniqueEmail("cy");
  await join(`${host}/launch?ref=zzzzzzzzzz`, cy);
  expect((await rows())[2]).toMatchObject({ email: cy, referrer: null, counted: false });
});
