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
// response since 2026-12-24, owner); on Starter the owner turns on both and writes the
// thank-you in its editor (Phase 10); a response then queues both jobs, and the public page's
// source has nothing of the email. The jobs Worker is not running here, so nothing is sent: its
// handlers have unit and database tests.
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
  const notify = page.getByRole("switch", { name: "Email the owner on every response" });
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
  // It starts filled in: the project's name, the owner's address, the only Email question.
  await expect(page.getByLabel("From")).toHaveValue("Site");
  await expect(page.getByLabel("Replies to").locator("option:checked")).toContainText("(owner)");
  await expect(page.getByText("The answer to “Your email”")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Subject" })).toHaveText(
    "Thanks for your response to Form name",
  );

  await page.getByLabel("From").fill("Papertwig");
  await expect(page.getByText("Leave out “Papertwig”")).toBeVisible();
  await page.getByLabel("From").fill("Acme Support");
  const message = page.getByRole("textbox", { name: "Message" });
  await message.fill("");
  await expect(page.getByText("Write a message.")).toBeVisible();
  // @ lists what fills in; the keyboard picks. An answer brings the warning.
  await message.pressSequentially("Hello @your");
  await expect(page.getByRole("option", { name: "Your email" })).toBeVisible();
  await message.press("Enter");
  await expect(page.getByText("Anyone can type any address")).toBeVisible();
  await page.getByRole("button", { name: "Link", exact: true }).click();
  await page.getByLabel("Web address").fill("http://acme.test");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByText("Enter an address starting with https://.")).toBeVisible();
  await page.getByLabel("Web address").fill("acme.test/help");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(message.getByRole("link", { name: "acme.test/help" })).toBeVisible();
  await saved(page);
  const [draft] = await query<{ thanks: unknown }>(
    "select draft_schema->'settings'->'thankYou' as thanks from form where id = $1",
    [formIdOf(formUrl)],
  );
  expect(draft?.thanks).toMatchObject({
    on: true,
    sender: "Acme Support",
    body: [
      [
        { text: expect.stringMatching(/^Hello \{\{q:.+\}\} $/) },
        { text: "acme.test/help", link: "https://acme.test/help" },
      ],
    ],
  });
  await page.setViewportSize(PHONE);
  await page.screenshot({ path: "test-results/response-emails-390.png", fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: "test-results/response-emails-1440.png", fullPage: true });
  await publish(page);

  const visitor = await visit(context, `${host}/survey`, PHONE);
  expect(await visitor.content()).not.toContain("Acme Support");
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
