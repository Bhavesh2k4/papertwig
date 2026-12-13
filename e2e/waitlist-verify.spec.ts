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

// Phase 4 slice 2: joining a waitlist sends a confirmation link. Opening it in a browser
// confirms (owner, 2026-12-13: the page posts by itself); a plain fetch, as mail scanners
// make, confirms nobody, and without JavaScript the page's button does it. Since slice 5
// the same link then shows the person's status. A repeat join looks exactly like the
// first. Nothing is sent from here: the test reads the sealed link from the local outbox.

test("join a waitlist, confirm by opening the emailed link, and join again unnoticed", async ({
  page,
  context,
  browser,
}) => {
  test.slow();
  await signIn(page);
  const project = `e2e-${crypto.randomUUID().slice(0, 8)}`;
  await page.goto(`${app}/dashboard/projects`);
  await openNewProject(page);
  await projectName(page).fill("Site");
  await projectAddress(page).fill(project);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("table", { name: "Projects" })).toContainText(project);
  await page.goto(FORMS);
  // No form yet: the Waitlist card opens the dialog with the template picked.
  const dialog = page.getByRole("dialog", { name: "New form" });
  await openWith(page.getByRole("button", { name: /^Waitlist/ }), dialog);
  await expect(dialog.getByRole("radio", { name: /^Waitlist/ })).toBeChecked();
  await dialog.getByLabel("Name", { exact: true }).fill("Launch");
  await dialog.getByRole("button", { name: "Create waitlist" }).click();
  await expect(page).toHaveURL(new RegExp(`^${FORMS}/[0-9a-f-]{36}$`));
  const formId = formIdOf(page.url());
  await publish(page);

  const host = `http://${project}.localhost:4302`;
  const email = uniqueEmail("wl");
  const join = async (typed: string) => {
    const visitor = await visit(context, `${host}/launch`, PHONE);
    await visitor.getByLabel("What's your email?").fill(typed);
    await visitor.getByRole("button", { name: "Next" }).click();
    await humanChecked(visitor);
    await visitor.getByRole("button", { name: "Submit" }).click();
    await expect(visitor.getByRole("heading", { name: "You're on the waitlist!" })).toBeVisible();
    await expect(visitor.getByText("Check your inbox to confirm your spot.")).toBeVisible();
    return visitor;
  };
  await join(email);

  // The link goes to this project's own host. Fetched without running the page, as a mail
  // scanner does, it changes nothing.
  const link = await sealedLinkFor("waitlist.verify_email", email);
  expect(link).toMatch(new RegExp(`^${host}/verify\\?token=[A-Za-z0-9_-]{43}$`));
  const entries = () =>
    query<{ email: string; verified: boolean }>(
      "select email_normalised as email, verified_at is not null as verified from waitlist_entry where form_id = $1 order by email",
      [formId],
    );
  const entry = async () =>
    (await entries())
      .filter((e) => e.email === email.toLowerCase())
      .map(({ verified }) => ({ verified }));
  const scanned = await page.request.get(link);
  expect(scanned.status()).toBe(200);
  expect(await scanned.text()).toContain("Confirm my email");
  expect(await entry()).toEqual([{ verified: false }]);

  // Opened in a browser, the link confirms by itself; it then shows the status, never the
  // button.
  const reader = await context.newPage();
  await reader.setViewportSize(PHONE);
  await reader.goto(link);
  await expect(reader.getByText("Thanks for confirming your email.")).toBeVisible();
  await expect(reader.getByRole("heading", { name: "You're on the list" })).toBeVisible();
  await expect(reader.locator('meta[name="referrer"]')).toHaveAttribute("content", "strict-origin");
  expect(await entry()).toEqual([{ verified: true }]);
  await reader.goto(link);
  await expect(reader.getByRole("heading", { name: "You're on the list" })).toBeVisible();
  await expect(reader.getByText("Thanks for confirming your email.")).toHaveCount(0);
  await expect(reader.getByRole("button", { name: "Confirm my email" })).toHaveCount(0);
  // The old query name is not read: a link must carry the token as `token`.
  await reader.goto(link.replace("?token=", "?t="));
  await expect(reader.getByRole("heading", { name: "This link no longer works" })).toBeVisible();

  // Without JavaScript the page says so and waits; its button confirms, by keyboard.
  const other = uniqueEmail("wl-plain");
  await join(other);
  const plain = await browser.newContext({ javaScriptEnabled: false });
  const still = await plain.newPage();
  await still.goto(await sealedLinkFor("waitlist.verify_email", other));
  await expect(still.getByRole("heading", { name: "Confirm your email" })).toBeVisible();
  await expect(
    still.getByText("Confirming your spot on Launch… If nothing happens, press the button."),
  ).toBeVisible();
  expect((await entries()).find((e) => e.email === other.toLowerCase())?.verified).toBe(false);
  await still.getByRole("button", { name: "Confirm my email" }).focus();
  await still.keyboard.press("Enter");
  await expect(still.getByText("Thanks for confirming your email.")).toBeVisible();
  expect((await entries()).find((e) => e.email === other.toLowerCase())?.verified).toBe(true);
  await plain.close();

  // The same email again, typed differently: the same thank-you, and nothing new stored.
  await join(` ${email.toUpperCase()} `);
  expect(await entry()).toEqual([{ verified: true }]);
  const [counted] = await query<{ n: number }>(
    "select count(*)::int as n from submission where form_id = $1",
    [formId],
  );
  expect(counted?.n).toBe(2);
});

test("an unknown link shows no confirm button", async ({ context }) => {
  const page = await context.newPage();
  await page.goto(`http://e2e-nobody.localhost:4302/verify?token=${"A".repeat(43)}`);
  await expect(page.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
});
