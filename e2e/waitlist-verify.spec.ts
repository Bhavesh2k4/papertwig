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

// Phase 4 slice 2: joining a waitlist sends a confirmation link; opening it shows a button,
// and the button confirms. Since slice 5 the same link then shows the person's status. A
// repeat join looks exactly like the first. Nothing is sent from here: the test reads the
// sealed link from the local outbox.

test("join a waitlist, confirm by the emailed link, and join again unnoticed", async ({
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

  // The link goes to this project's own host; opening it changes nothing.
  const link = await sealedLinkFor("waitlist.verify_email", email);
  expect(link).toMatch(new RegExp(`^${host}/verify\\?token=[A-Za-z0-9_-]{43}$`));
  const reader = await context.newPage();
  await reader.setViewportSize(PHONE);
  await reader.goto(link);
  await expect(reader.getByRole("heading", { name: "Confirm your email" })).toBeVisible();
  await expect(reader.getByText("keep your spot on Launch.")).toBeVisible();
  await expect(reader.locator('meta[name="referrer"]')).toHaveAttribute("content", "strict-origin");
  const entry = () =>
    query<{ verified: boolean }>(
      "select verified_at is not null as verified from waitlist_entry where form_id = $1",
      [formId],
    );
  expect(await entry()).toEqual([{ verified: false }]);

  // The button confirms, by keyboard; the link then shows the status, never the button.
  await reader.getByRole("button", { name: "Confirm my email" }).focus();
  await reader.keyboard.press("Enter");
  await expect(reader.getByText("Thanks for confirming your email.")).toBeVisible();
  await expect(reader.getByRole("heading", { name: "You're on the list" })).toBeVisible();
  expect(await entry()).toEqual([{ verified: true }]);
  await reader.goto(link);
  await expect(reader.getByRole("heading", { name: "You're on the list" })).toBeVisible();
  await expect(reader.getByText("Thanks for confirming your email.")).toHaveCount(0);
  await expect(reader.getByRole("button", { name: "Confirm my email" })).toHaveCount(0);
  // The old query name is not read: a link must carry the token as `token`.
  await reader.goto(link.replace("?token=", "?t="));
  await expect(reader.getByRole("heading", { name: "This link no longer works" })).toBeVisible();

  // The same email again, typed differently: the same thank-you, and nothing new stored.
  await join(` ${email.toUpperCase()} `);
  expect(await entry()).toEqual([{ verified: true }]);
  const [counted] = await query<{ n: number }>(
    "select count(*)::int as n from submission where form_id = $1",
    [formId],
  );
  expect(counted?.n).toBe(1);
});

test("an unknown link shows no confirm button", async ({ context }) => {
  const page = await context.newPage();
  await page.goto(`http://e2e-nobody.localhost:4302/verify?token=${"A".repeat(43)}`);
  await expect(page.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
});
