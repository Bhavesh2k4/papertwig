import { expect, type Locator, type Page, type Request, test } from "@playwright/test";
import {
  clearForm,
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
  // A new form starts with an email question and an ending; the tests build their own.
  await expect(order(page).getByRole("listitem")).toHaveCount(1);
  await expect(order(page)).toContainText("What's your email?");
  await clearForm(page);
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
  // Another type with options keeps them.
  await page.getByRole("combobox", { name: /^Question type/ }).click();
  await page.getByRole("option", { name: "Multiple choice" }).click();
  await expect(
    page.getByRole("button", { name: /^Question 1, Multiple choice: How did you hear of us\?/ }),
  ).toBeVisible();
  await expect(settings(page).getByRole("textbox", { name: "Option 1" })).toHaveValue("A friend");
  await saved(page);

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
  const map = page.getByRole("region", { name: "Logic map" });
  await expect(map.getByRole("button", { name: /^\d\. / })).toHaveCount(3);
  await map.getByRole("button", { name: /^1\. Coming\?/ }).click();
  const logic = page.getByRole("region", { name: "Logic for question 1" });
  await logic.getByRole("button", { name: "Add a rule" }).click();
  // Not filled in yet: saved, and marked on the map.
  await expect(map.getByText("Has a rule to fix")).toBeVisible();
  const answers = logic.getByRole("group", { name: "Rule 1, condition 1: value" });
  await answers.getByRole("button", { name: "Option 2" }).click();
  await logic.getByLabel("Rule 1: go to").selectOption({ label: "3. Email" });
  await expect(map.getByText("Has a rule to fix")).toHaveCount(0);
  await saved(page);

  // The picked question's lines carry their answers.
  await expect(map.getByText("Option 2", { exact: true })).toBeVisible();
  await expect(map.getByText("Else", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\?tab=logic$/);

  // Everyone goes to Email: nobody is left to ask "Who with?".
  await logic.getByLabel("Else: go to").selectOption({ label: "3. Email" });
  await expect(map.getByRole("button", { name: /^2\. Who with\?/ })).toContainText(
    "Nobody gets here",
  );
  await logic.getByLabel("Else: go to").selectOption({ label: "Next question" });
  await expect(map.getByText("Nobody gets here")).toHaveCount(0);

  // Two conditions that cannot both be true are pointed out; with "or" they can.
  await logic.getByRole("button", { name: "Rule 1: add condition" }).click();
  await logic.getByLabel("Rule 1, condition 2: look at").selectOption({ label: "This answer" });
  await logic.getByLabel("Rule 1, condition 2: check").selectOption({ label: "is left empty" });
  await expect(logic.getByText("these can't all be true together")).toBeVisible();
  await expect(map.getByText("A rule never happens")).toBeVisible();
  await logic.getByRole("button", { name: "or", exact: true }).click();
  await expect(logic.getByText("these can't all be true together")).toHaveCount(0);
  await logic.getByRole("button", { name: "Remove condition 2 of Rule 1" }).click();
  await saved(page);

  await openTab(page, "Build");
  await expect(page.getByRole("list", { name: "Problems" })).toHaveCount(0);
  await expect(settings(page).getByText("1 rule", { exact: true })).toBeVisible();

  // Move Email to the top: the jump now points backwards. Saved anyway, and flagged.
  await moveUp(page, "Move question 3, Email", 2, 3);
  await expect.poll(() => labels(page)).toEqual(["Email", "Coming?", "Who with?"]);
  await saved(page);
  const problems = page.getByRole("list", { name: "Problems" });
  await expect(problems).toContainText("A rule can only go to a later question.");
  await expect(page.getByText("1 problem to fix before publishing")).toBeVisible();

  await page.reload();
  await expect(problems).toContainText("A rule can only go to a later question.");
  await expect.poll(() => labels(page)).toEqual(["Email", "Coming?", "Who with?"]);

  // The Logic tab says it on the rule itself.
  await openTab(page, "Logic");
  await map.getByRole("button", { name: /^2\. Coming\?/ }).click();
  await expect(
    page
      .getByRole("region", { name: "Logic for question 2" })
      .getByText("A rule can only go to a later question."),
  ).toBeVisible();
});

test("logic: deleting a question keeps the rules that use it, to be fixed", async ({ page }) => {
  await signIn(page);
  await newForm(page, "Deleting");
  await add(page, "Single choice");
  await setLabel(page, "Coming?");
  await add(page, "Short text");
  await setLabel(page, "Who with?");
  await add(page, "Long text");
  await setLabel(page, "Notes");
  await add(page, "Email");
  await setLabel(page, "Email");

  // After "Who with?": if "Coming?" is Option 2, go to Email; else, go to Email too.
  await openTab(page, "Logic");
  const map = page.getByRole("region", { name: "Logic map" });
  await map.getByRole("button", { name: /^2\. Who with\?/ }).click();
  let logic = page.getByRole("region", { name: "Logic for question 2" });
  await logic.getByRole("button", { name: "Add a rule" }).click();
  await logic.getByLabel("Rule 1, condition 1: look at").selectOption({ label: "1. Coming?" });
  await logic
    .getByRole("group", { name: "Rule 1, condition 1: value" })
    .getByRole("button", { name: "Option 2" })
    .click();
  await logic.getByLabel("Rule 1: go to").selectOption({ label: "4. Email" });
  await logic.getByLabel("Else: go to").selectOption({ label: "4. Email" });

  // A number cleared by hand comes back; it does not become 0.
  await logic.getByRole("button", { name: "Add a calculation" }).click();
  const number = logic.getByLabel("Calculation 1: number");
  await number.fill("5");
  await number.fill("");
  await number.blur();
  await expect(number).toHaveValue("5");
  await saved(page);

  const remove = async (n: number) => {
    await openTab(page, "Build");
    await page.getByRole("button", { name: `Question ${n} actions` }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await expect(page.getByText("Rules that use its answer stay")).toBeVisible();
    await page.getByRole("button", { name: "Delete question", exact: true }).click();
  };

  // Without "Notes", Email comes next, and "Else" still says where it goes.
  await remove(3);
  await openTab(page, "Logic");
  await map.getByRole("button", { name: /^2\. Who with\?/ }).click();
  await expect(logic.getByLabel("Else: go to").locator("option:checked")).toHaveText("3. Email");
  await expect(map.getByText("Has a rule to fix")).toHaveCount(0);

  // Without "Coming?", the rule waits for the owner instead of going or fitting everyone.
  await remove(1);
  await saved(page);
  const problems = page.getByRole("list", { name: "Problems" });
  await expect(problems).toContainText("Pick a question this form has.");
  // A new question of the same type does not take over the old one's rule.
  await add(page, "Single choice");
  await saved(page);
  await page.reload();
  await expect(problems).toContainText("Pick a question this form has.");

  await openTab(page, "Logic");
  await expect(map.getByText("Has a rule to fix")).toHaveCount(1);
  await map.getByRole("button", { name: /^1\. Who with\?/ }).click();
  logic = page.getByRole("region", { name: "Logic for question 1" });
  const subject = logic.getByLabel("Rule 1, condition 1: look at");
  await expect(subject.locator("option:checked")).toHaveText("A deleted question");
  await expect(logic.getByText("Never happens")).toHaveCount(0);
  await subject.selectOption({ label: "This answer" });
  await expect(map.getByText("Has a rule to fix")).toHaveCount(0);
  await saved(page);
  await openTab(page, "Build");
  await expect(problems).toHaveCount(0);
});

test("logic: only a second “is” for the same answer is off, and an empty only-if says so", async ({
  page,
}) => {
  await signIn(page);
  await newForm(page, "Same answer");
  await add(page, "Multiple choice");
  await add(page, "Short text");
  await add(page, "Email");
  await openTab(page, "Logic");
  const map = page.getByRole("region", { name: "Logic map" });
  await map.getByRole("button", { name: /^1\. / }).click();
  const logic = page.getByRole("region", { name: "Logic for question 1" });
  const answer = (rule: number) =>
    logic
      .getByRole("group", { name: `Rule ${rule}, condition 1: value` })
      .getByRole("button", { name: "Option 1" });
  await logic.getByRole("button", { name: "Add a rule" }).click();
  await answer(1).click();
  await logic.getByRole("button", { name: "Add else if" }).click();
  await expect(answer(2)).toBeDisabled();
  const check = logic.getByLabel("Rule 2, condition 1: check");
  for (const label of ["includes all of", "doesn't include"]) {
    await check.selectOption({ label });
    await expect(answer(2)).toBeEnabled();
  }
  await answer(2).click();
  await expect(answer(2)).toHaveAttribute("aria-pressed", "true");
  await logic.getByRole("button", { name: "Remove rule 2" }).click();
  await logic.getByRole("button", { name: "Remove rule 1" }).click();

  await logic.getByRole("button", { name: "Add a calculation" }).click();
  await expect(map.getByText("Has a rule to fix")).toHaveCount(0);
  await logic.getByRole("button", { name: "Calculation 1: only if" }).click();
  await expect(map.getByText("Has a rule to fix")).toBeVisible();
  const sum = logic.getByRole("group", { name: "Calculation 1", exact: true });
  const unfinished = sum.getByText("Fill this in, or remove it, before you publish.");
  await expect(unfinished).toBeVisible();
  await sum.getByRole("button", { name: "Option 1" }).click();
  await expect(unfinished).toHaveCount(0);
  await expect(map.getByText("Has a rule to fix")).toHaveCount(0);
});

test("deleting a variable, a hidden field or an ending says what happens to its rules", async ({
  page,
}) => {
  await signIn(page);
  await newForm(page, "What goes");
  await add(page, "Single choice");
  await add(page, "Email");
  const addEnding = page.getByRole("button", { name: "Add ending" }).first();
  for (const title of ["Bye", "Thanks"]) {
    await addEnding.click();
    await page.getByRole("region", { name: "Preview" }).getByLabel("Ending title").fill(title);
  }
  await openTab(page, "Settings");
  await page.getByRole("button", { name: "Hidden fields & variables" }).click();
  await page.getByRole("button", { name: "Add hidden field" }).click();
  await page.getByRole("button", { name: "Add variable" }).click();

  // If Option 1, and score1 is at least 10, and h1 is ads: go to Thanks.
  await openTab(page, "Logic");
  const map = page.getByRole("region", { name: "Logic map" });
  await map.getByRole("button", { name: /^1\. / }).click();
  const logic = page.getByRole("region", { name: "Logic for question 1" });
  await logic.getByRole("button", { name: "Add a rule" }).click();
  await logic
    .getByRole("group", { name: "Rule 1, condition 1: value" })
    .getByRole("button", { name: "Option 1" })
    .click();
  const subject = (n: number) => logic.getByLabel(`Rule 1, condition ${n}: look at`);
  for (const [n, name, value] of [
    [2, "score1", "10"],
    [3, "h1", "ads"],
  ] as const) {
    await logic.getByRole("button", { name: "Rule 1: add condition" }).click();
    await subject(n).selectOption({ label: name });
    if (name === "h1")
      await logic.getByLabel(`Rule 1, condition ${n}: check`).selectOption({ label: "is" });
    await logic.getByLabel(`Rule 1, condition ${n}: value`).fill(value);
  }
  const go = logic.getByLabel("Rule 1: go to");
  await go.selectOption({ label: "Thanks" });
  await expect(map.getByText("Has a rule to fix")).toHaveCount(0);

  // The variable here, the hidden field in Settings: both ask first, and the rule stays.
  const stay = "Rules that use it stay, for you to fix before you publish.";
  await page.getByRole("button", { name: "Delete variable score1" }).click();
  await expect(page.getByRole("alert").filter({ hasText: stay })).toContainText(
    "Used in 1 place. Points and sums that change it go.",
  );
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(subject(2).locator("option:checked")).toHaveText("score1 (deleted)");
  await expect(map.getByText("Has a rule to fix")).toBeVisible();

  await openTab(page, "Settings");
  await page.getByRole("button", { name: "Hidden fields & variables" }).click();
  const bin = page.getByRole("button", { name: "Delete hidden field h1" });
  const asks = page.getByRole("alert").filter({ hasText: stay });
  await bin.click();
  await page.getByRole("button", { name: "Keep", exact: true }).click();
  await expect(asks).toHaveCount(0);
  await expect(bin).toBeVisible();
  await bin.click();
  await expect(asks).toContainText("Used in 1 place.");
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(bin).toHaveCount(0);

  // Deleting Thanks sends the rule to Bye; without Bye, it waits for a place to go.
  const removeLast = async (says: string) => {
    await openTab(page, "Build");
    await page
      .getByRole("button", { name: /^Ending \d+ actions/ })
      .last()
      .click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await expect(page.getByRole("dialog").getByText(says)).toBeVisible();
    await page.getByRole("button", { name: "Delete ending", exact: true }).last().click();
    await openTab(page, "Logic");
    await map.getByRole("button", { name: /^1\. / }).click();
  };
  await removeLast("“Thanks” goes. Rules that lead to it go to “Bye” instead.");
  await expect(go.locator("option:checked")).toHaveText("Bye");
  await removeLast("“Bye” goes. Rules that lead to it stay, for you to fix before you publish.");
  await expect(go.locator("option:checked")).toHaveText("Choose where");
  await expect(subject(3).locator("option:checked")).toHaveText("h1 (deleted)");
  await saved(page);
});

test("logic: the map drags, zooms and goes back, and a drag picks no question", async ({
  page,
}) => {
  await signIn(page);
  await newForm(page, "Moving map");
  await add(page, "Short text");
  await add(page, "Email");
  await openTab(page, "Logic");
  const map = page.getByRole("region", { name: "Logic map" });
  const card = (n: number) => map.getByRole("button", { name: new RegExp(`^${n}\\. `) });
  const zoom = map.getByRole("status", { name: "Zoom" });
  const place = async () => {
    const box = await card(1).boundingBox();
    if (!box) throw new Error("the card is not on the page");
    return { x: Math.round(box.x), y: Math.round(box.y) };
  };
  await card(2).click();
  const reset = map.getByRole("button", { name: "Reset view" });
  await reset.click();
  const start = await place();
  await expect(zoom).toHaveText("100%");

  // A drag that begins on a card moves the map and leaves question 2 picked.
  await page.mouse.move(start.x + 20, start.y + 20);
  await page.mouse.down();
  await page.mouse.move(start.x + 80, start.y + 60, { steps: 5 });
  await page.mouse.up();
  await expect.poll(place).toEqual({ x: start.x + 60, y: start.y + 40 });
  await expect(card(2)).toHaveAttribute("aria-pressed", "true");
  await card(1).click();
  await expect(card(1)).toHaveAttribute("aria-pressed", "true");

  // The wheel moves it; with Ctrl, which is also how a trackpad's pinch arrives, it zooms.
  await page.mouse.wheel(0, 30);
  await expect.poll(place).toEqual({ x: start.x + 60, y: start.y + 10 });
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -100);
  await page.keyboard.up("Control");
  await expect(zoom).toHaveText("128%");
  await map.getByRole("button", { name: "Zoom out" }).click();
  await expect(zoom).toHaveText("103%");

  await reset.click();
  await expect(zoom).toHaveText("100%");
  await expect.poll(place).toEqual(start);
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
  await expect(pageB.getByRole("heading", { name: "Page not found" })).toBeVisible();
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
  await settings(page).getByRole("button", { name: "Theme" }).click();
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
