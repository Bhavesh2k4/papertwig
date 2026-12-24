import { expect, test } from "@playwright/test";
import {
  addQuestion,
  formIdOf,
  humanChecked,
  newForm,
  openTab,
  PHONE,
  publish,
  query,
  saved,
  signIn,
  subscribe,
  visit,
} from "./form-helpers";

// Phase 6 slice 4b: Settings › Emails. On Free both switches are locked (the email on every
// response since 2026-12-24, owner); on Starter the owner turns on both, the thank-you to the
// Email question's answer with their own message; a response then queues both jobs. The jobs Worker is not running here, so nothing is sent: its handlers
// have unit and database tests.
test("emails on every response and thank-yous are for paid plans; a response queues both", async ({
  page,
  context,
}) => {
  test.slow();
  await signIn(page);
  const { host, formUrl } = await newForm(page, "Survey");
  await addQuestion(page, "Email", "Your email");
  await openTab(page, "Settings");
  await page
    .getByRole("navigation", { name: "Settings" })
    .getByRole("button", { name: "Emails" })
    .click();
  const notify = page.getByRole("switch", { name: "Email me on every response" });
  const thanks = page.getByRole("switch", { name: "Thank-you email to the responder" });
  await expect(thanks).toBeDisabled();
  await expect(notify).toBeDisabled();
  await expect(notify).not.toBeChecked();

  await subscribe(page, "starter");
  await page.reload();
  await openTab(page, "Settings");
  await page
    .getByRole("navigation", { name: "Settings" })
    .getByRole("button", { name: "Emails" })
    .click();
  await notify.click();
  await thanks.click();
  await expect(notify).toBeChecked();
  await expect(thanks).toBeChecked();
  // The form's only Email question is chosen for them.
  await expect(page.getByText("Send to")).toBeVisible();
  await expect(page.getByText("Your email", { exact: true }).last()).toBeVisible();

  const message = page.getByRole("textbox", { name: "Message" });
  await message.fill("See www.example.com");
  await expect(
    page.getByText("Leave out web addresses: this email carries no links."),
  ).toBeVisible();
  await message.fill("Thanks!\nWe read every response.");
  await expect(page.getByText("Leave out web addresses")).toHaveCount(0);
  await expect(page.getByText("31 / 500")).toBeVisible();
  await saved(page);
  await page.setViewportSize(PHONE);
  await page.screenshot({ path: "test-results/response-emails-390.png", fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: "test-results/response-emails-1440.png", fullPage: true });
  await publish(page);

  const visitor = await visit(context, `${host}/survey`, PHONE);
  await visitor.getByLabel("Your email").fill("ada@example.com");
  await humanChecked(visitor);
  await visitor.getByRole("button", { name: "Submit" }).click();
  await expect(visitor.getByRole("heading", { name: "Thank you" })).toBeVisible();

  const jobs = await query<{ topic: string }>(
    `select o.topic from outbox o join form f on f.workspace_id = o.workspace_id
      where f.id = $1 and o.topic like 'response.%' order by o.topic`,
    [formIdOf(formUrl)],
  );
  expect(jobs.map((j) => j.topic)).toEqual(["response.notify", "response.thank_you"]);
});
