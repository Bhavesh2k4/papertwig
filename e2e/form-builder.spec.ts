import { expect, type Locator, type Page, type Request, test } from "@playwright/test";
import {
  openNewForm,
  openNewProject,
  openTab,
  pickType,
  projectAddress,
  projectName,
} from "./form-helpers";
import { app, magicLinkFor, requestLink, uniqueEmail, uniqueIp } from "./sign-in-helpers";

// Phase 3 slice 4 and the builder refresh: the full-screen form builder. Each test signs in
// a new user, so it starts with an empty workspace.

const FORMS = `${app}/dashboard/forms`;

async function signIn(page: Page): Promise<void> {
  const ip = uniqueIp();
  await page.setExtraHTTPHeaders({ "cf-connecting-ip": ip });
  const email = uniqueEmail("e2e-builder");
  expect((await requestLink(page.request, email, ip)).status()).toBe(303);
  await page.goto(await magicLinkFor(email));
  await expect(page).toHaveURL(`${app}/dashboard/projects`);
}

async function newForm(page: Page, name = "Contact us"): Promise<string> {
  await page.goto(`${app}/dashboard/projects`);
  await openNewProject(page);
  await projectName(page).fill("Site");
  const project = `e2e-${crypto.randomUUID().slice(0, 8)}`;
  await projectAddress(page).fill(project);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/projects/${project}`);
  await page.goto(FORMS);
  await (await openNewForm(page)).getByLabel("Name", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Create form" }).click();
  await expect(page).toHaveURL(new RegExp(`^${FORMS}/[0-9a-f-]{36}$`));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
  return page.url();
}

const saveState = (page: Page) => page.locator("p[role=status][data-state]");
const saved = (page: Page) => expect(saveState(page)).toHaveAttribute("data-state", "saved");
const order = (page: Page) => page.getByRole("list", { name: "Questions in order" });
const labels = async (page: Page) =>
  (await order(page).getByRole("listitem").locator("span.truncate").allTextContents()).map((s) =>
    s.trim(),
  );

const add = pickType;

async function setLabel(page: Page, text: string): Promise<void> {
  const box = page.getByRole("region", { name: "Preview" }).getByLabel("Question title");
  await box.fill(text);
  await expect(order(page)).toContainText(text);
}

/** Keyboard only: focus the handle, Space to lift, arrows to move, Space to drop. Each key
 * waits for dnd-kit's announcement, as a screen-reader user would hear it. dnd-kit starts
 * listening for arrows a tick after the lift, so the first arrow is retried until it is
 * heard (a person never presses that fast). */
async function moveUp(page: Page, handle: string, steps: number, total: number): Promise<void> {
  const live = page.locator(`[id^="DndLiveRegion"]`);
  await page.getByRole("button", { name: handle }).focus();
  await page.keyboard.press("Space");
  await expect(live).toContainText(`over position ${total} of ${total}`);
  await expect(async () => {
    await page.keyboard.press("ArrowUp");
    await expect(live).toContainText(`over position ${total - 1} of ${total}`, { timeout: 300 });
  }).toPass();
  for (let k = 2; k <= steps; k++) {
    await page.keyboard.press("ArrowUp");
    await expect(live).toContainText(`over position ${total - k} of ${total}`);
  }
  await page.keyboard.press("Space");
  await expect(live).toContainText("Dropped");
}

const settings = (page: Page): Locator => page.getByRole("region", { name: "Settings" });

test("signed out, the forms pages go to sign-in", async ({ page }) => {
  for (const path of ["", `/${crypto.randomUUID()}`]) {
    await page.goto(`${FORMS}${path}`);
    await expect(page).toHaveURL(`${app}/sign-in`);
  }
});

test("with no project, the forms address asks for one first", async ({ page }) => {
  await signIn(page);
  await page.goto(FORMS);
  await expect(page).toHaveURL(`${app}/dashboard/projects`);
  await expect(page.getByRole("heading", { name: "Create your first project" })).toBeVisible();
});

test("build a form: add, edit, reorder by keyboard, delete, autosave survives a reload", async ({
  page,
}) => {
  await signIn(page);
  const url = await newForm(page);
  await expect(page.getByText("No questions yet. Add one to start.")).toBeVisible();
  // Full screen: the app's sidebar is not there.
  await expect(page.getByRole("navigation", { name: "Projects" })).toHaveCount(0);

  await add(page, "Short text");
  await setLabel(page, "Your name");
  await add(page, "Email");
  await setLabel(page, "Your email");
  await add(page, "Single choice");
  await setLabel(page, "How did you hear of us?");
  await settings(page).getByRole("textbox", { name: "Option 1" }).fill("A friend");
  await saved(page);
  expect(await labels(page)).toEqual(["Your name", "Your email", "How did you hear of us?"]);

  // The preview is the public renderer, with the latest draft, its titles edited in place.
  // Steps layout: it shows the selected question.
  await page.getByRole("button", { name: /^Question 1, Short text:/ }).click();
  const preview = page.getByRole("region", { name: "Preview" });
  const title = preview.getByRole("textbox", { name: "Question title" });
  await expect(title).toHaveValue("Your name");
  await title.fill("Your full name");
  await expect(order(page)).toContainText("Your full name");
  await setLabel(page, "Your name");
  await saved(page);

  // Arrow keys on the preview walk the list, answers unchecked (the email is empty), and
  // the list and the settings follow. Up and down work from the title box as well.
  await preview.locator("form").click({ position: { x: 8, y: 40 } });
  await page.keyboard.press("ArrowDown");
  await expect(title).toHaveValue("Your email");
  await page.keyboard.press("ArrowRight");
  await expect(title).toHaveValue("How did you hear of us?");
  await expect(page.getByRole("button", { name: /^Question 3, Single choice:/ })).toHaveAttribute(
    "aria-current",
    "true",
  );
  await expect(settings(page).getByRole("textbox", { name: "Option 1" })).toHaveValue("A friend");
  await title.focus();
  await page.keyboard.press("ArrowUp");
  await expect(title).toHaveValue("Your email");
  // Left and right stay with the title box's cursor.
  await title.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(title).toHaveValue("Your email");
  await expect(page.getByRole("button", { name: /^Question 2, Email:/ })).toHaveAttribute(
    "aria-current",
    "true",
  );

  await moveUp(page, "Move question 3, How did you hear of us?", 2, 3);
  await expect
    .poll(() => labels(page))
    .toEqual(["How did you hear of us?", "Your name", "Your email"]);

  await page.getByRole("button", { name: "Question 3 actions" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete question", exact: true }).click();
  await expect(order(page).getByRole("listitem")).toHaveCount(2);
  await saved(page);

  await page.reload();
  await expect.poll(() => labels(page)).toEqual(["How did you hear of us?", "Your name"]);
  await page
    .getByRole("button", { name: /^Question 1, Single choice: How did you hear of us\?/ })
    .click();
  await expect(settings(page).getByRole("textbox", { name: "Option 1" })).toHaveValue("A friend");

  // The list shows the draft.
  await page.goto(FORMS);
  const row = page.getByRole("table", { name: "Forms" }).locator("tbody tr");
  await expect(row).toContainText("Contact us");
  await expect(row).toContainText("Draft");
  await row.getByRole("link", { name: "Contact us", exact: true }).click();
  await expect(page).toHaveURL(url);
});

test("logic: a rule jumps, the map shows it, and a move that breaks it is saved and flagged", async ({
  page,
}) => {
  await signIn(page);
  await newForm(page, "Branching");
  await add(page, "Single choice");
  await setLabel(page, "Coming?");
  await add(page, "Short text");
  await setLabel(page, "Who with?");
  await add(page, "Email");
  await setLabel(page, "Email");

  // On "Coming?", jump to Email when the answer is Option 2: in the Logic tab, which keeps
  // the draft (the tabs switch in place).
  await openTab(page, "Logic");
  await page
    .getByRole("navigation", { name: "Questions" })
    .getByRole("button", { name: /^Question 1, Single choice: Coming\?/ })
    .click();
  const logic = page.getByRole("region", { name: "Logic for question 1" });
  await logic.getByRole("button", { name: "Add rule" }).click();
  await logic.getByLabel("Rule 1: go to").selectOption({ label: "3 · Email" });
  await logic.getByRole("button", { name: "Rule 1, condition 1: value: Option 1" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Option 1" }).click();
  await page.getByRole("menuitemcheckbox", { name: "Option 2" }).click();
  await page.keyboard.press("Escape");
  await expect(
    logic.getByRole("button", { name: "Rule 1, condition 1: value: Option 2" }),
  ).toBeVisible();
  await saved(page);

  // The map: a card per question (a button that picks it), Submit, and the jump's label.
  const map = page.getByRole("region", { name: "Logic map" });
  await expect(map.getByRole("button", { name: /^Question \d/ })).toHaveCount(3);
  await expect(map.getByText("Submit", { exact: true })).toBeVisible();
  await expect(map.getByText("Option 2", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\?tab=logic$/);

  // All other cases go to Email too; the List view says so, and puts it back.
  await logic.getByLabel("All other cases go to").selectOption({ label: "3 · Email" });
  await saved(page);
  await page.getByRole("button", { name: "List", exact: true }).click();
  const rules = page.getByRole("table", { name: "Rules, by question" });
  await expect(rules).toContainText("1 · Coming?");
  await expect(rules).toContainText("is Option 2");
  await expect(rules).toContainText("Other cases");
  await rules.getByRole("button", { name: "Other cases of question 1: options" }).click();
  await page.getByRole("menuitem", { name: "Go to the next question" }).click();
  await expect(rules).not.toContainText("Other cases");
  await saved(page);
  await rules.getByRole("button", { name: "Rule 1 of question 1: options" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  await expect(logic.getByLabel("All other cases go to")).toHaveValue("");

  await openTab(page, "Build");
  await expect(page.getByRole("list", { name: "Problems" })).toHaveCount(0);
  await expect(settings(page).getByText("1 rule", { exact: true })).toBeVisible();

  // Move Email to the top: the jump now points backwards. Saved anyway, and flagged.
  await moveUp(page, "Move question 3, Email", 2, 3);
  await expect.poll(() => labels(page)).toEqual(["Email", "Coming?", "Who with?"]);
  await saved(page);
  const problems = page.getByRole("list", { name: "Problems" });
  await expect(problems).toContainText("Jumps can only go to a later question.");
  await expect(page.getByText("1 problem to fix before publishing")).toBeVisible();

  await page.reload();
  await expect(problems).toContainText("Jumps can only go to a later question.");
  await expect.poll(() => labels(page)).toEqual(["Email", "Coming?", "Who with?"]);
});

test("a save from a stale tab is refused, not merged", async ({ page, context }) => {
  await signIn(page);
  const url = await newForm(page);
  const other = await context.newPage();
  await other.goto(url);
  await expect(other.getByRole("heading", { level: 1 })).toHaveText("Contact us");

  // Wait for this tab's save to reach the server before the other tab edits.
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && r.url() === url),
    add(page, "Email"),
  ]);
  await saved(page);

  await add(other, "Short text");
  await expect(saveState(other)).toHaveAttribute("data-state", "stopped");
  await expect(other.getByText("This form was changed in another tab")).toBeVisible();
  await expect(other.getByRole("button", { name: "Reload" })).toBeVisible();

  await page.reload();
  // The dashboard streams in after a reload; wait for the list before reading it.
  await expect(order(page).getByRole("listitem")).toHaveCount(1);
  expect(await labels(page)).toEqual(["Untitled question"]);
  // The row names its type (an icon on screen, words for assistive technology).
  await expect(order(page).getByRole("button", { name: /^Question 1, Email:/ })).toBeVisible();
});

test("another workspace gets 404 for the builder and cannot save over the draft", async ({
  page,
  browser,
}) => {
  await signIn(page);
  const url = await newForm(page);
  await add(page, "Email");
  await setLabel(page, "Mine");
  const [req]: Request[] = await Promise.all([
    page.waitForRequest((r) => r.method() === "POST" && r.url() === url),
    page.getByLabel("Question title").fill("Mine, edited"),
  ]);
  await saved(page);

  const other = await browser.newContext();
  const pageB = await other.newPage();
  await signIn(pageB);
  // A soft 404: the dashboard's loading boundary has started streaming (status 200, as in
  // Next.js), and the page shows Not found with none of A's form.
  await pageB.goto(url);
  await expect(pageB.getByRole("heading", { name: "Nothing's nested here." })).toBeVisible();
  await expect(pageB.getByText("Contact us")).toHaveCount(0);

  // Replay A's save with B's session: the action finds no such form.
  const headers = { ...(await req.allHeaders()) };
  delete headers.cookie;
  delete headers["content-length"];
  const replay = await pageB.request.post(url, {
    headers,
    data: req.postDataBuffer() ?? undefined,
    maxRedirects: 0,
  });
  expect(await replay.text()).toContain("not_found");
  await other.close();

  await page.reload();
  await expect(order(page)).toContainText("Mine, edited");
});

test("tablets get a picker and a panel; phones get chips and an Edit panel; nothing scrolls sideways", async ({
  page,
}) => {
  await signIn(page);
  await newForm(page);
  for (const width of [390, 834, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await add(page, "Matrix");
    await saved(page);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `sideways scroll at ${width}px`).toBe(0);
  }

  // Phone: chips pick a question; Edit raises its panel and Done lowers it.
  await page.setViewportSize({ width: 390, height: 844 });
  const chips = page.getByRole("navigation", { name: "Questions" });
  await chips.getByRole("button", { name: /^Question 1, Matrix:/ }).click();
  await expect(page.getByRole("region", { name: "Preview" })).toBeVisible();
  const edit = page.getByRole("button", { name: "Edit question 1" });
  await edit.click();
  await expect(page.getByRole("tab", { name: "Question 1" })).toBeFocused();
  await expect(page.getByRole("tabpanel").getByText("Question type")).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(edit).toBeFocused();

  // Tablet: the panel is always open; the drawer holds the lists; ‹ › step through.
  await page.setViewportSize({ width: 834, height: 1194 });
  await expect(page.getByRole("navigation", { name: "Questions" })).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Question 1" })).toBeVisible();
  await page.getByRole("button", { name: "Next question" }).click();
  await expect(page.getByRole("tab", { name: "Question 2" })).toBeVisible();
  await page.getByRole("button", { name: "Questions and endings" }).click();
  const drawer = page.getByRole("dialog", { name: "Questions and endings" });
  await drawer.getByRole("button", { name: /^Question 3,/ }).click();
  await expect(drawer).toBeHidden();
  await expect(page.getByRole("tab", { name: "Question 3" })).toBeVisible();
});

test("endings: add one, edit it in place, make it the default; settings and share tabs", async ({
  page,
}) => {
  await signIn(page);
  await newForm(page, "Ends");
  await add(page, "Email");
  await setLabel(page, "Email");
  await page.getByRole("button", { name: "Add ending" }).click();
  await page.getByRole("button", { name: "Add ending" }).click();
  // The new ending is selected: the panel is Ending | Design, the preview shows it.
  await expect(settings(page).getByRole("tab", { name: "Ending" })).toBeVisible();
  const title = page.getByRole("region", { name: "Preview" }).getByLabel("Ending title");
  await title.fill("See you soon");
  await expect(page.getByRole("list", { name: "Endings" })).toContainText("See you soon");
  await page.getByRole("button", { name: "Ending 2 actions" }).click();
  await page.getByRole("menuitem", { name: "Make default" }).click();
  await expect(page.getByRole("button", { name: "Ending 1, default: See you soon" })).toBeVisible();
  await settings(page).getByRole("tab", { name: "Design" }).click();
  await expect(settings(page).getByRole("group", { name: "Theme" })).toBeVisible();
  await saved(page);

  await openTab(page, "Settings");
  const nav = page.getByRole("navigation", { name: "Settings" });
  await expect(nav.getByRole("button", { name: "Language" })).toHaveCount(0);
  await nav.getByRole("button", { name: "Access" }).click();
  await page.getByRole("switch", { name: "Accept responses" }).click();
  await saved(page);
  // A new workspace is on Free, which has passwords too (owner, 2026-12-23).
  await page.getByRole("button", { name: "Add password" }).click();
  await page.getByLabel("Password", { exact: true }).fill("open sesame");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByText("Password saved.")).toBeVisible();
  await page.getByRole("button", { name: "Remove password" }).click();
  await expect(page.getByText("Password removed.")).toBeVisible();

  await openTab(page, "Share");
  await expect(page.getByText("The link works once you publish.")).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(/\?tab=share$/);
});

test("delete a form from the list", async ({ page }) => {
  await signIn(page);
  await newForm(page, "Short lived");
  await page.goto(FORMS);
  await page.getByRole("button", { name: "More actions for Short lived" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete form" }).click();
  await expect(page.getByRole("heading", { name: "No forms yet" })).toBeVisible();
});
