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
import { app } from "./sign-in-helpers";

// Phase 4 slice 1: the Waitlist template. Each test signs in a new user, so the workspace
// starts with no form.

test("start a waitlist from the empty state by keyboard, publish it and join it", async ({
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
  await expect(page.getByRole("list", { name: "Projects" })).toContainText(project);

  // No form yet: the two template cards are the way to start, not the header button.
  await page.goto(FORMS);
  await expect(page.getByRole("button", { name: /^Blank form/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "New form", exact: true })).toHaveCount(0);
  const dialog = page.getByRole("dialog", { name: "New form" });
  const card = page.getByRole("button", { name: /^Waitlist/ });
  await openWith(card, dialog); // a click until hydrated; the keyboard below
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await card.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();

  // The card is picked and its name suggested; switching swaps a suggested name only.
  const waitlist = dialog.getByRole("radio", { name: /^Waitlist/ });
  const name = dialog.getByLabel("Name", { exact: true });
  await expect(waitlist).toBeChecked();
  await expect(name).toHaveValue("Waitlist");
  await waitlist.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(dialog.getByRole("radio", { name: /^Blank form/ })).toBeChecked();
  await expect(name).toHaveValue("");
  await expect(dialog.getByRole("button", { name: "Create form" })).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(name).toHaveValue("Waitlist");
  await name.fill("Launch list");
  await waitlist.focus();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowRight");
  await expect(name).toHaveValue("Launch list");
  await dialog.getByRole("button", { name: "Create waitlist" }).click();

  // The builder opens with the email first, then the name.
  await expect(page).toHaveURL(new RegExp(`^${FORMS}/[0-9a-f-]{36}$`));
  const formId = formIdOf(page.url());
  const order = page.getByRole("list", { name: "Questions in order" });
  await expect(order.getByRole("listitem")).toHaveCount(2);
  await expect(order.getByRole("listitem").first()).toContainText("What's your email?");
  await expect(order.getByRole("listitem").nth(1)).toContainText("What's your name?");
  const [row] = await query<{ kind: string }>("select kind from form where id = $1", [formId]);
  expect(row?.kind).toBe("waitlist");

  // It publishes as it is, and a visitor on a phone joins and sees the thank-you page.
  await publish(page);
  const visitor = await visit(context, `http://${project}.localhost:4302/launch-list`, PHONE);
  await visitor.getByLabel("What's your email?").fill("ada@example.com");
  await visitor.getByRole("button", { name: "Next" }).click();
  await visitor.getByLabel("What's your name?").fill("Ada");
  await humanChecked(visitor);
  await visitor.getByRole("button", { name: "Submit" }).click();
  await expect(visitor.getByRole("heading", { name: "You're on the waitlist!" })).toBeVisible();
  await expect(visitor.getByRole("link", { name: /LinkedIn/ })).toBeVisible();

  // The list tags it, and with a form there the header button is back.
  await page.goto(FORMS);
  const listed = page
    .getByRole("table", { name: "Forms" })
    .getByRole("row", { name: /Launch list/ });
  await expect(listed.getByText("Waitlist", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "New form", exact: true })).toBeVisible();
});

test("with no form yet, New › Form in the top bar opens the dialog on Blank form", async ({
  page,
}) => {
  await signIn(page);
  await page.goto(`${app}/dashboard/projects`);
  await openNewProject(page);
  await projectName(page).fill("Site");
  await projectAddress(page).fill(`e2e-${crypto.randomUUID().slice(0, 8)}`);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(
    page.getByRole("list", { name: "Projects" }).getByRole("heading", { level: 2 }),
  ).toHaveCount(1);

  await page.goto(`${FORMS}?new=1`);
  const dialog = page.getByRole("dialog", { name: "New form" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("radio", { name: /^Blank form/ })).toBeChecked();
});
