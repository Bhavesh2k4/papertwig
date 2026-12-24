import { expect, test } from "@playwright/test";
import {
  FORMS,
  formIdOf,
  humanChecked,
  newForm,
  openNewProject,
  openNewWaitlist,
  PHONE,
  projectAddress,
  projectName,
  publish,
  query,
  signIn,
  visit,
} from "./form-helpers";
import { app } from "./sign-in-helpers";

// Phase 4 slice 1: the Waitlist template, started from Overview since Phase 5b (Forms has
// one plain "New form"). Each test signs in a new user, so the workspace starts with no form.

test("start the project's waitlist from Overview by keyboard, publish it and join it", async ({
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
  await expect(page).toHaveURL(`${app}/dashboard/projects/${project}`);

  // Forms offers no waitlist (Phase 5b): its empty state has one button, no templates.
  await page.goto(FORMS);
  await expect(page.getByRole("button", { name: "New form", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Waitlist/ })).toHaveCount(0);

  // Overview's "New waitlist": a click until hydrated, then the keyboard.
  const dialog = await openNewWaitlist(page, project);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  // Closing ends by putting focus back on the button, as a keyboard user expects; Enter
  // pressed before then, while the dialog finishes closing, is lost (CI, 2026-12-22).
  await expect(page.getByRole("button", { name: "New waitlist" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();

  // The name is suggested and focused; the address under it follows what is typed.
  const name = dialog.getByLabel("Name", { exact: true });
  const address = dialog.locator("#form-address");
  await expect(name)
    .toBeFocused()
    .catch(async (error: unknown) => {
      // Say where focus went: this failed on CI only (PR #56), never locally.
      const active = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 200));
      throw new Error(`Focus is on ${active ?? "nothing"}`, { cause: error });
    });
  await expect(name).toHaveValue("Waitlist");
  await expect(address).toContainText(`${project}.localhost:4302/waitlist`);
  await name.fill("Launch list");
  await expect(address).toContainText(`${project}.localhost:4302/launch-list`);
  await page.keyboard.press("Enter");

  // The builder opens with the email first, then the name.
  await expect(page).toHaveURL(new RegExp(`^${FORMS}/[0-9a-f-]{36}$`));
  const formId = formIdOf(page.url());
  const order = page.getByRole("list", { name: "Questions in order" });
  await expect(order.getByRole("listitem")).toHaveCount(2);
  await expect(order.getByRole("listitem").first()).toContainText("What's your email?");
  await expect(order.getByRole("listitem").nth(1)).toContainText("What's your name?");
  const [row] = await query<{ kind: string }>("select kind from form where id = $1", [formId]);
  expect(row?.kind).toBe("waitlist");

  // Overview now opens it instead of offering another: a draft in the builder.
  const overview = `${app}/dashboard/projects/${project}`;
  const button = page.getByRole("link", { name: "Waitlist", exact: true });
  const builder = page.url();
  await page.goto(overview);
  await expect(button).toHaveAttribute("href", `/dashboard/forms/${formId}`);
  await expect(page.getByRole("button", { name: "New waitlist" })).toHaveCount(0);
  await page.goto(builder);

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

  // The list tags it, and Overview now opens its signups.
  await page.goto(FORMS);
  const listed = page
    .getByRole("table", { name: "Forms" })
    .getByRole("row", { name: /Launch list/ });
  await expect(listed.getByText("Waitlist", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "New form", exact: true })).toBeVisible();
  await page.goto(overview);
  await button.click();
  await expect(page).toHaveURL(`${FORMS}/${formId}/waitlist`);
});

test("a second waitlist from another tab is refused, with a link to the first", async ({
  page,
  context,
}) => {
  await signIn(page);
  const project = `e2e-${crypto.randomUUID().slice(0, 8)}`;
  await page.goto(`${app}/dashboard/projects`);
  await openNewProject(page);
  await projectName(page).fill("Tabs");
  await projectAddress(page).fill(project);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/projects/${project}`);

  // Both tabs offer "New waitlist"; the first one to create wins.
  const other = await context.newPage();
  const late = await openNewWaitlist(other, project);
  await (await openNewWaitlist(page, project))
    .getByRole("button", { name: "Create waitlist" })
    .click();
  await expect(page).toHaveURL(new RegExp(`^${FORMS}/[0-9a-f-]{36}$`));
  const formId = formIdOf(page.url());

  await late.getByRole("button", { name: "Create waitlist" }).click();
  await expect(late.getByRole("alert")).toContainText("This project already has a waitlist.");
  await late.getByRole("link", { name: "Open it" }).click();
  await expect(other).toHaveURL(`${FORMS}/${formId}`);
});

test("New form: ?new=1 opens it, and the address follows the name past a taken one", async ({
  page,
}) => {
  await signIn(page);
  const { host } = await newForm(page, "Contact");
  const pagesHost = new URL(host).host;

  await page.goto(`${FORMS}?new=1`);
  const dialog = page.getByRole("dialog", { name: "New form" });
  await expect(dialog).toBeVisible();
  const name = dialog.getByLabel("Name", { exact: true });
  const address = dialog.locator("#form-address");
  await expect(name).toBeFocused();
  await expect(name).toHaveValue("");
  await expect(address).toContainText(`${pagesHost}/contact-us`); // the placeholder's
  await name.fill("Contact");
  await expect(address).toContainText(`${pagesHost}/contact-2`);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`^${FORMS}/[0-9a-f-]{36}$`));
  const [row] = await query<{ slug: string }>("select slug from form where id = $1", [
    formIdOf(page.url()),
  ]);
  expect(row?.slug).toBe("contact-2");
});
