import { expect, type Page, test } from "@playwright/test";
import {
  FORMS,
  formIdOf,
  humanChecked,
  openNewProject,
  openTab,
  openWith,
  PHONE,
  projectAddress,
  projectName,
  publish,
  query,
  saved,
  signIn,
  visit,
} from "./form-helpers";
import { app, sealedLinkFor, uniqueEmail } from "./sign-in-helpers";

// Phase 4 slice 7: a form can link to its owner's privacy notice, Papertwig has its own
// short notice, and a waitlist member can leave from their emailed link (confirmed or
// not), after a second press. Their response and entry go.

const NOTICE = "https://papertwig.com/privacy";

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow).toBe(false);
}

test("our privacy notice is public", async ({ page }) => {
  await page.goto(`${app}/privacy`);
  await expect(page.getByRole("heading", { level: 1, name: "Privacy notice" })).toBeVisible();
  await expect(page).toHaveTitle("Privacy notice · Papertwig");
  await expect(page.getByRole("link", { name: "privacy@papertwig.com" })).toHaveAttribute(
    "href",
    "mailto:privacy@papertwig.com",
  );
  await noSidewaysScroll(page);
  await page.setViewportSize(PHONE);
  await noSidewaysScroll(page);
  await page.screenshot({ path: "test-results/privacy-390.png", fullPage: true });
});

test("a waitlist links its privacy notice, and members can leave", async ({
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

  // Settings › General: https only, said under the field.
  await openTab(page, "Settings");
  const field = page.getByRole("textbox", { name: "Privacy notice link" });
  await field.fill("http://papertwig.com/privacy");
  await expect(page.getByText("Enter an address starting with https://.")).toBeVisible();
  await field.fill(NOTICE);
  await expect(page.getByText("Enter an address starting with https://.")).toHaveCount(0);
  await saved(page);
  await publish(page);

  const host = `http://${project}.localhost:4302`;
  const join = async (email: string) => {
    const visitor = await visit(context, `${host}/launch`, PHONE);
    const notice = visitor.getByRole("link", { name: "Privacy notice" });
    await expect(notice).toHaveAttribute("href", NOTICE);
    await expect(notice).toHaveAttribute("target", "_blank");
    await expect(notice).toHaveAttribute("rel", "noopener noreferrer");
    await visitor.getByLabel("What's your email?").fill(email);
    await visitor.getByRole("button", { name: "Next" }).click();
    await humanChecked(visitor);
    await visitor.getByRole("button", { name: "Submit" }).click();
    await expect(visitor.getByRole("heading", { name: "You're on the waitlist!" })).toBeVisible();
    await visitor.close();
  };
  const entries = async () =>
    (
      await query<{ n: number }>(
        "select count(*)::int as n from waitlist_entry where form_id = $1",
        [formId],
      )
    )[0]?.n;
  const responses = async () =>
    (
      await query<{ n: number }>("select count(*)::int as n from submission where form_id = $1", [
        formId,
      ])
    )[0]?.n;

  // Ada confirms, then leaves from her status page, by keyboard only.
  const ada = uniqueEmail("ada");
  await join(ada);
  const bo = uniqueEmail("bo");
  await join(bo);
  expect(await entries()).toBe(2);
  const adaLink = await sealedLinkFor("waitlist.verify_email", ada);
  const reader = await context.newPage();
  await reader.setViewportSize(PHONE);
  await reader.goto(adaLink); // opening the link confirms (2026-12-13)
  await expect(reader.getByText("Thanks for confirming your email.")).toBeVisible();

  await reader.getByRole("link", { name: "Leave the waitlist" }).focus();
  await reader.keyboard.press("Enter");
  await expect(
    reader.getByRole("heading", { level: 1, name: "Leave the waitlist?" }),
  ).toBeVisible();
  await expect(reader.getByText("Friends you invited keep their places.")).toBeVisible();
  await noSidewaysScroll(reader);
  await reader.screenshot({ path: "test-results/waitlist-leave-390.png", fullPage: true });
  await reader.setViewportSize({ width: 1440, height: 900 });
  await noSidewaysScroll(reader);
  await reader.screenshot({ path: "test-results/waitlist-leave-1440.png", fullPage: true });

  // "Keep my place" goes back and changes nothing.
  await reader.getByRole("link", { name: "Keep my place" }).click();
  await expect(reader.getByRole("heading", { level: 1, name: "You're on the list" })).toBeVisible();
  expect(await entries()).toBe(2);

  await reader.getByRole("link", { name: "Leave the waitlist" }).click();
  await reader.getByRole("button", { name: "Leave the waitlist" }).focus();
  await reader.keyboard.press("Enter");
  await expect(
    reader.getByRole("heading", { level: 1, name: "You've left the waitlist" }),
  ).toBeVisible();
  await expect(reader).toHaveURL(`${host}/verify?status=left`);
  expect(await entries()).toBe(1);
  expect(await responses()).toBe(1);
  await reader.goto(adaLink);
  await expect(
    reader.getByRole("heading", { level: 1, name: "This link no longer works" }),
  ).toBeVisible();

  // Bo never confirmed: "Didn't sign up?" removes the signup from the confirm page. With
  // JavaScript that page confirms by itself (2026-12-13), so it stays only without it.
  const boLink = await sealedLinkFor("waitlist.verify_email", bo);
  const plain = await browser.newContext({ javaScriptEnabled: false });
  const still = await plain.newPage();
  await still.goto(boLink);
  await still.getByRole("link", { name: "Remove this email" }).click();
  await expect(still.getByRole("heading", { level: 1, name: "Remove this email?" })).toBeVisible();
  await still.getByRole("button", { name: "Remove this email" }).click();
  await expect(
    still.getByRole("heading", { level: 1, name: "You've left the waitlist" }),
  ).toBeVisible();
  await plain.close();
  expect(await entries()).toBe(0);
  expect(await responses()).toBe(0);

  // Opening the leave question without pressing removes nobody; a mail scanner only reads.
  await join(ada);
  const again = await sealedLinkFor("waitlist.verify_email", ada);
  await reader.goto(`${again}&leave=1`);
  await expect(reader.getByRole("heading", { level: 1, name: "Remove this email?" })).toBeVisible();
  expect(await entries()).toBe(1);
});
