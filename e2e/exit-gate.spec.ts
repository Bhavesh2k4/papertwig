import { pbkdf2Sync, randomBytes } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import {
  addQuestion,
  formIdOf,
  humanChecked,
  newForm,
  openTab,
  PDF,
  PHONE,
  publish,
  query,
  saved,
  signIn,
  visit,
} from "./form-helpers";
import { app, magicLinkFor, uniqueEmail, uniqueIp } from "./sign-in-helpers";

// The Phase 3 exit gate (docs/phases/03-forms.md) and the builder refresh's access
// settings, each as one journey through the real app and pages builds.

const settings = (page: Page) => page.getByRole("region", { name: "Settings" });

test("exit gate: sign up, create, publish, submit on a phone, read", async ({ page, context }) => {
  // Sign up: a magic link to a new address makes the account and its workspace.
  await page.setExtraHTTPHeaders({ "cf-connecting-ip": uniqueIp() });
  const email = uniqueEmail("e2e-gate");
  await page.goto(`${app}/sign-in`);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
  await page.goto(await magicLinkFor(email));
  await expect(page).toHaveURL(`${app}/dashboard/projects`);

  const { host, formUrl } = await newForm(page, "Early access");
  await addQuestion(page, "Email", "Your email");
  await addQuestion(page, "Long text", "What would you use it for?");
  await publish(page);

  const visitor = await visit(context, `${host}/early-access`, PHONE);
  await visitor.getByLabel("Your email").fill("ada@example.com");
  await visitor.getByRole("button", { name: "Next" }).click();
  await visitor.getByLabel("What would you use it for?").fill("Planning a launch");
  await humanChecked(visitor);
  await visitor.getByRole("button", { name: "Submit" }).click();
  await expect(visitor.getByRole("heading", { name: "Thank you" })).toBeVisible();
  expect(await visitor.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    PHONE.width,
  );

  // The owner reads it: the inbox row, then the response itself.
  await page
    .getByRole("navigation", { name: "Form" })
    .getByRole("link", { name: "Responses" })
    .click();
  await expect(page).toHaveURL(`${formUrl}/responses`);
  const rows = page.getByRole("list", { name: "Responses" }).getByRole("link");
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText("ada@example.com");
  await rows.click();
  const answers = page.getByRole("list", { name: "Answers" });
  await expect(answers.getByText("Planning a launch")).toBeVisible();
  await expect(answers.getByText("ada@example.com")).toBeVisible();
});

test("exit gate: a branching form with a file upload takes the right path; the owner opens the file", async ({
  page,
  context,
}) => {
  await signIn(page);
  const { host, formUrl } = await newForm(page, "Apply now");
  await addQuestion(page, "Single choice", "Do you have a CV?");
  await settings(page).getByRole("textbox", { name: "Option 1" }).fill("Yes");
  await settings(page).getByRole("textbox", { name: "Option 2" }).fill("No");
  await addQuestion(page, "Short text", "Why not?");
  await settings(page).getByRole("switch", { name: "Required" }).click();
  await addQuestion(page, "File upload", "Your CV");
  await saved(page);

  // "Yes" jumps past "Why not?" to the upload.
  await openTab(page, "Logic");
  await page
    .getByRole("region", { name: "Logic map" })
    .getByRole("button", { name: /^1\. / })
    .click();
  const logic = page.getByRole("region", { name: "Logic for question 1" });
  await logic.getByRole("button", { name: "Add a rule" }).click();
  await logic.getByRole("button", { name: "Yes", exact: true }).click();
  await logic.getByLabel("Rule 1: go to").selectOption({ label: "3. Your CV" });
  await saved(page);
  await openTab(page, "Build");
  await publish(page);

  const visitor = await visit(context, `${host}/apply-now`, PHONE);
  await visitor.getByRole("radio", { name: "Yes" }).click();
  await visitor.getByRole("button", { name: "Next" }).click();
  // The required "Why not?" is skipped, not asked.
  await expect(visitor.getByLabel("Why not?")).toHaveCount(0);
  await visitor
    .getByLabel("Your CV")
    .setInputFiles({ name: "cv.pdf", mimeType: "application/pdf", buffer: PDF });
  await expect(visitor.getByRole("button", { name: "Remove cv.pdf" })).toBeVisible();
  await humanChecked(visitor);
  await visitor.getByRole("button", { name: "Submit" }).click();
  await expect(visitor.getByRole("heading", { name: "Thank you" })).toBeVisible();

  const [row] = await query<{ answers: Record<string, unknown> }>(
    "select answers from submission where form_id = $1",
    [formIdOf(formUrl)],
  );
  expect(Object.keys(row?.answers ?? {}).sort()).toEqual(["q1", "q3"]);

  await page.goto(`${formUrl}/responses`);
  await page.getByRole("list", { name: "Responses" }).getByRole("link").click();
  // The question their path never reached.
  await expect(
    page
      .getByRole("list", { name: "Answers" })
      .getByRole("listitem")
      .filter({ hasText: "Why not?" }),
  ).toContainText("No answer");
  const link = page.getByRole("link", { name: "cv.pdf" });
  const opened = await page.request.get(`${app}${(await link.getAttribute("href")) ?? ""}`, {
    maxRedirects: 0,
  });
  expect(opened.status()).toBe(303);
  const file = await page.request.get(opened.headers().location ?? "");
  expect(file.status()).toBe(200);
  expect(file.headers()["content-type"]).toBe("application/pdf");
  expect(Buffer.from(await file.body()).equals(PDF)).toBe(true);
});

/** The stored form of a password, as core's hashPassword writes it. */
function passwordHash(password: string): string {
  const salt = randomBytes(16);
  const hash = pbkdf2Sync(password, salt, 100_000, 32, "sha256");
  return `pbkdf2$100000$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

test("access: prefill from the link, business emails, one response each, a password, closing", async ({
  page,
  context,
  browser,
}) => {
  // Five journeys in one test, each with a publish; 30s is too tight on a loaded machine.
  test.slow();
  await signIn(page);
  const { host, formUrl } = await newForm(page, "Beta list");
  const formId = formIdOf(formUrl);
  await addQuestion(page, "Email", "Work email");
  await settings(page).getByRole("switch", { name: "Only business emails" }).click();
  await addQuestion(page, "Short text", "Heard from");
  await settings(page).getByRole("textbox", { name: "Prefill from link" }).fill("ref");
  await saved(page);
  await openTab(page, "Settings");
  await page
    .getByRole("navigation", { name: "Settings" })
    .getByRole("button", { name: "Access" })
    .click();
  await page.getByRole("switch", { name: "One response per person" }).click();
  await saved(page);
  await publish(page);
  const url = `${host}/beta-list`;

  const visitor = await visit(context, `${url}?ref=newsletter`);
  await visitor.getByLabel("Work email").fill("someone@gmail.com");
  await visitor.getByRole("button", { name: "Next" }).click();
  await expect(visitor.getByText("Use your work email address.")).toBeVisible();
  await visitor.getByLabel("Work email").fill("ada@acme.com");
  await visitor.getByRole("button", { name: "Next" }).click();
  await expect(visitor.getByLabel("Heard from")).toHaveValue("newsletter");
  await humanChecked(visitor);
  await visitor.getByRole("button", { name: "Submit" }).click();
  await expect(visitor.getByRole("heading", { name: "Thank you" })).toBeVisible();
  await visitor.reload();
  await expect(visitor.getByText("You have already answered this form. Thank you.")).toBeVisible();

  // A password, set on the row (the hash is made here): the questions stay on the server
  // until the browser unlocks the form.
  await query("update form set password_hash = $1 where id = $2", [
    passwordHash("open sesame"),
    formId,
  ]);
  const fresh = await browser.newContext();
  const guest = await fresh.newPage();
  await guest.setExtraHTTPHeaders({ "cf-connecting-ip": uniqueIp() });
  await guest.goto(`${url}?ref=x`);
  await expect(guest.getByText("This form needs a password.")).toBeVisible();
  expect(await guest.content()).not.toContain("Work email");
  await guest.getByLabel("Password").fill("guess");
  await guest.getByRole("button", { name: "Open the form" }).click();
  await expect(guest.locator("form").getByRole("alert")).toHaveText("That password is not right.");
  await guest.getByLabel("Password").fill("open sesame");
  await guest.getByRole("button", { name: "Open the form" }).click();
  await expect(guest).toHaveURL(`${url}?ref=x`);
  await expect(guest.getByLabel("Work email")).toBeVisible();
  await fresh.close();

  // Closing takes effect on publish.
  await query("update form set password_hash = null where id = $1", [formId]);
  await page
    .getByRole("navigation", { name: "Settings" })
    .getByRole("button", { name: "Access" })
    .click();
  await page.getByRole("switch", { name: "Accept responses" }).click();
  await saved(page);
  await publish(page);
  const late = await browser.newContext();
  const lateVisitor = await late.newPage();
  await lateVisitor.goto(url);
  await expect(lateVisitor.getByText("This form is no longer taking responses.")).toBeVisible();
  await late.close();
});
