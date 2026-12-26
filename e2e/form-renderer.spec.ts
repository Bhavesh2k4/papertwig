import { expect, type Page, test } from "@playwright/test";

// Phase 3 slice 3: the public form renderer, on the dev-only /dev/form samples
// (apps/app/app/dev/form/samples.ts). Submit and upload are stubs until slices 6 and 7.
const DEV = "http://localhost:5173/dev/form";

/** Open a sample and wait until React has hydrated the form. */
const open = async (page: Page, query: string) => {
  await page.goto(`${DEV}?${query}`);
  await expect(page.locator("form[data-ready]")).toBeVisible();
};

const sent = async (page: Page) => {
  await page.getByText("What would be sent").click();
  return JSON.parse((await page.getByTestId("sent").textContent()) ?? "null");
};

const focusedIn = (page: Page, questionId: string) =>
  page.evaluate(
    (id) => document.getElementById(`q-${id}`)?.contains(document.activeElement),
    questionId,
  );

test.describe("steps layout, by keyboard alone", () => {
  test("walks the branch, recalls answers and reaches the scored ending", async ({ page }) => {
    await open(page, `form=branching&ref=newsletter`);
    await expect(page.getByText("Question 1 of 5")).toBeVisible();

    await page.getByLabel("What is your name?").focus();
    await page.keyboard.type("Ada");
    await page.keyboard.press("Enter");

    await expect(page.getByText("Do you have a pet, Ada?")).toBeVisible();
    expect(await focusedIn(page, "pet")).toBe(true);
    await page.keyboard.press("Space"); // Yes, the first option
    await page.keyboard.press("Enter");

    await expect(page.getByText("Which kind?")).toBeVisible();
    expect(await focusedIn(page, "kind")).toBe(true);
    await page.keyboard.press("ArrowDown"); // Dog
    await page.keyboard.press("Enter");

    // Enter makes a new line in long text; Ctrl+Enter continues.
    await expect(page.getByLabel("Tell us about them")).toBeFocused();
    await page.keyboard.type("Loud");
    await page.keyboard.press("Enter");
    await page.keyboard.type("and happy");
    await expect(page.getByLabel("Tell us about them")).toHaveValue("Loud\nand happy");
    await page.keyboard.press("Control+Enter");

    await expect(page.getByLabel("How old is your Dog?")).toBeFocused();
    await expect(page.getByRole("button", { name: "Submit" })).toBeVisible();
    await page.keyboard.type("3");
    await page.keyboard.press("Enter");

    await expect(page.getByRole("heading", { name: "Thanks, Ada" })).toBeVisible();
    await expect(page.getByText("You scored 10. Came from: newsletter")).toBeVisible();
    expect(await sent(page)).toEqual({
      answers: { name: "Ada", pet: "yes", kind: "dog", about: "Loud\nand happy", "pet-age": 3 },
      hidden: { ref: "newsletter" },
      confirmed: {},
    });
  });

  test("a jump to an ending submits from that question", async ({ page }) => {
    await open(page, `form=branching`);
    await page.getByLabel("What is your name?").fill("Bo");
    await page.keyboard.press("Enter");
    await page.getByRole("radio", { name: "No" }).click();
    await expect(page.getByRole("button", { name: "Submit" })).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "No pet, no problem" })).toBeVisible();
    expect(await sent(page)).toEqual({
      answers: { name: "Bo", pet: "no" },
      hidden: {},
      confirmed: {},
    });
  });

  test("shows and announces a missing answer, then clears it when fixed", async ({ page }) => {
    await open(page, `form=branching`);
    const name = page.getByLabel("What is your name?");
    await name.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText("This question needs an answer.")).toBeVisible();
    await expect(page.locator("form").getByRole("alert")).toHaveText("One answer needs attention.");
    await expect(name).toHaveAttribute("aria-invalid", "true");
    await expect(name).toHaveAccessibleDescription("This question needs an answer.");
    await expect(name).toBeFocused();
    await page.keyboard.type("Ada");
    await expect(page.getByText("This question needs an answer.")).toHaveCount(0);
  });

  test("Tab reaches the options of a question shown after the first page", async ({ page }) => {
    await open(page, `form=branching`);
    await page.getByLabel("What is your name?").fill("Di");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "OK" }).focus();
    await page.keyboard.press("Shift+Tab");
    expect(await page.evaluate(() => document.activeElement?.getAttribute("type"))).toBe("radio");
    expect(await focusedIn(page, "pet")).toBe(true);
    await page.keyboard.press("Space");
    await expect(page.locator("#q-pet input:checked")).toHaveCount(1);
  });

  test("going back and changing an answer changes the path", async ({ page }) => {
    await open(page, `form=branching`);
    await page.getByLabel("What is your name?").fill("Cy");
    await page.keyboard.press("Enter");
    await page.getByRole("radio", { name: "Yes" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByText("Question 3 of 5")).toBeVisible();
    await page.getByRole("button", { name: "Back" }).click();
    await page.getByRole("radio", { name: "No" }).click();
    await expect(page.getByText("Question 2 of 2")).toBeVisible();
    await page.getByRole("button", { name: "Submit" }).click();
    await expect(page.getByRole("heading", { name: "No pet, no problem" })).toBeVisible();
  });

  test("what was typed in a number box is still there after going back", async ({ page }) => {
    await open(page, `form=branching`);
    await page.getByLabel("What is your name?").fill("Eve");
    await page.keyboard.press("Enter");
    await page.getByRole("radio", { name: "Yes" }).click();
    await page.getByRole("button", { name: "OK" }).click();
    await page.getByRole("radio", { name: "Cat" }).click();
    await page.getByRole("button", { name: "OK" }).click();
    await page.getByRole("button", { name: "OK" }).click();
    const age = page.getByLabel("How old is your Cat?");
    await age.fill("about 3");
    await page.getByRole("button", { name: "Back" }).click();
    await expect(page.getByLabel("Tell us about them")).toBeVisible();
    await page.getByRole("button", { name: "OK" }).click();
    // Not a number: it is shown, so the message about it makes sense.
    await expect(age).toHaveValue("about 3");
  });

  test("goes on by itself after a choice, and never submits by itself", async ({ page }) => {
    const submit = page.getByRole("button", { name: "Submit" });
    const done = page.getByRole("heading", { name: "All done" });
    // Longer than the pause before it goes on (ADVANCE_MS, 350 ms).
    const pause = () => page.waitForTimeout(900);
    await open(page, `form=auto`);
    // "No" ends the form: the visitor still presses Submit.
    await page.getByRole("radio", { name: "No" }).click();
    await pause();
    await expect(submit).toBeVisible();
    await expect(done).toHaveCount(0);
    // "Yes" leads on, though until then this was the last page.
    await page.getByRole("radio", { name: "Yes" }).click();
    await expect(page.getByText("How was it?")).toBeVisible();
    await page.getByRole("radio", { name: "Good" }).click();
    await pause();
    await expect(done).toHaveCount(0);
    await submit.click();
    await expect(done).toBeVisible();
    expect(await sent(page)).toEqual({
      answers: { more: "yes", how: "good" },
      hidden: {},
      confirmed: {},
    });
  });

  test("arrow keys go on and back; text boxes and radios keep the arrows they use", async ({
    page,
  }) => {
    await open(page, `form=branching`);
    const name = page.getByLabel("What is your name?");
    const stage = () => page.locator("form").click({ position: { x: 8, y: 40 } });
    await name.focus();
    // Down checks the page as OK does.
    await page.keyboard.press("ArrowDown");
    await expect(page.getByText("This question needs an answer.")).toBeVisible();
    await page.keyboard.type("Ada");
    // Left and right move the cursor in a text box.
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowRight");
    await expect(page.getByText("Question 1 of 5")).toBeVisible();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByText("Do you have a pet, Ada?")).toBeVisible();
    // On a radio the arrows change the choice. No ends the form here: the last page.
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("radio", { name: "No" })).toBeChecked();
    await expect(page.getByText("Question 2 of 2")).toBeVisible();

    // A click on the stage gives the form all four arrows.
    await stage();
    await expect(page.locator("form")).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(name).toBeFocused();
    await expect(name).toHaveValue("Ada");
    await stage();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByText("Do you have a pet, Ada?")).toBeVisible();
    // The arrows never submit from the last page.
    await stage();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("button", { name: "Submit" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "No pet, no problem" })).toHaveCount(0);
  });
});

test("answers too long for one response are not sent, and the visitor is told", async ({
  page,
}) => {
  await open(page, `form=long`);
  const text = "x".repeat(10_000);
  for (let n = 1; n <= 7; n++) await page.getByLabel(`Part ${n}`).fill(text);
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(
    page.getByText("Your answers are too long to send. Shorten one and try again."),
  ).toBeVisible();
  await expect(page.getByTestId("sent")).toHaveCount(0);
  await page.getByLabel("Part 7").fill("short");
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByTestId("sent")).toHaveCount(1);
  const { answers } = await sent(page);
  expect(Object.keys(answers)).toHaveLength(7);
  expect(answers["part-7"]).toBe("short");
});

test("sections layout groups questions and a jump skips the rest of a section", async ({
  page,
}) => {
  await open(page, `form=sections`);
  await expect(page.getByRole("heading", { name: "About you" })).toBeVisible();
  await expect(page.getByLabel("Work email")).toBeVisible();
  await expect(page.getByText("Page 1 of 3")).toBeVisible();

  await page.getByRole("radio", { name: "Yes" }).click();
  await expect(page.getByLabel("Work email")).toHaveCount(0);
  await expect(page.getByText("Page 1 of 2")).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("heading", { name: "Last thing" })).toBeVisible();
  await page.getByRole("button", { name: "Submit" }).click();
  expect(await sent(page)).toEqual({ answers: { student: "yes" }, hidden: {}, confirmed: {} });
});

test("recalled answers are shown as text, never as markup", async ({ page }) => {
  await open(page, `form=every`);
  const attack = '<img src=x onerror="window.__pwned=1">';
  await page.getByRole("textbox", { name: "Your name (required)" }).fill(attack);
  const label = page.locator("#q-story-label");
  await expect(label).toContainText(`Tell us more, ${attack}`);
  await expect(label.locator("img")).toHaveCount(0);
  expect(await page.evaluate(() => "__pwned" in window)).toBe(false);
});

const HEAVY =
  /date-question|phone-question|signature-question|file-question|react-day-picker|libphonenumber|signature_pad/;

test("heavy question types load only on forms that use them", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await open(page, `form=light`);
  await page.getByLabel("Name").fill("Ada");
  await page.waitForLoadState("networkidle");
  expect(requests.filter((u) => HEAVY.test(u))).toEqual([]);

  requests.length = 0;
  await open(page, `form=every`);
  await page.waitForLoadState("networkidle");
  for (const name of ["date-question", "phone-question", "signature-question", "file-question"]) {
    expect(
      requests.some((u) => u.includes(name)),
      name,
    ).toBe(true);
  }
});

test("every question type answers and submits", async ({ page }) => {
  await open(page, `form=every`);
  await page.getByRole("textbox", { name: "Your name (required)" }).fill("Ada");
  await page.getByLabel("Email").first().fill("ada@example.com");

  await page.locator("#q-phone").getByRole("combobox", { name: "Country code" }).click();
  await page.getByRole("option", { name: "United Kingdom +44" }).click();
  await page.getByLabel("Phone", { exact: true }).fill("020 7946 0000");

  await page.getByLabel("Age").fill("36");
  await page.getByRole("button", { name: /Start date/ }).click();
  await page.getByRole("grid").getByRole("button").nth(10).click();
  await expect(page.getByRole("button", { name: /Start date/ })).not.toContainText("Pick a date");

  await page.getByLabel("Address line 1").fill("1 High St");
  await page.getByLabel("City", { exact: true }).fill("Leeds");
  await page.getByRole("combobox", { name: "Country", exact: true }).click();
  await page.getByRole("option", { name: "United Kingdom" }).click();

  const contact = page.locator("#q-who");
  await contact.getByLabel("Name").fill("Ada L");
  await contact.getByLabel("Email").fill("ada@example.com");

  await page.getByRole("radio", { name: "Pro" }).click();
  await page.getByRole("checkbox", { name: "Forms" }).click();
  await page.getByRole("checkbox", { name: "Wall" }).click();
  await page.getByRole("combobox", { name: /Nearest city/ }).click();
  await page.getByRole("option", { name: "Pune" }).click();
  await page.getByRole("radio", { name: "Bold" }).click();
  await page.getByRole("radio", { name: "4 of 5" }).click();
  await page.locator("#q-agree").getByRole("radio", { name: "5", exact: true }).click();
  await page.locator("#q-nps").getByRole("radio", { name: "0", exact: true }).click();

  const slider = page.getByRole("slider", { name: "Budget" });
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#q-budget output")).toHaveText("10");

  await page.getByRole("button", { name: "Move Support up" }).click();
  await expect(page.getByRole("button", { name: "Move Support up" })).toBeFocused();
  await page.getByRole("radio", { name: "Great" }).first().click();

  await page.locator("#q-files-input").setInputFiles({
    name: "plan.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4"),
  });
  await expect(page.getByText("plan.pdf")).toBeVisible();

  await page.getByLabel("Or type your name to sign").fill("Ada L");
  await page.getByRole("button", { name: "Sign", exact: true }).click();
  await expect(page.getByText("Signed", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByRole("heading", { name: "Thank you" })).toBeVisible();
  const { answers } = await sent(page);
  expect(answers).toMatchObject({
    name: "Ada",
    email: "ada@example.com",
    phone: "+442079460000",
    age: 36,
    home: { line1: "1 High St", city: "Leeds", country: "GB" },
    who: { name: "Ada L", email: "ada@example.com" },
    plan: "pro",
    tools: ["forms", "wall"],
    city: "pune",
    look: "bold",
    stars: 4,
    agree: 5,
    nps: 0,
    budget: 10,
    order: ["price", "support", "speed"],
    grid: { setup: "great" },
  });
  expect(answers.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(answers.files).toHaveLength(1);
  expect(answers.sign).toMatch(/^[0-9a-f-]{36}$/);
});

for (const width of [390, 1440]) {
  test(`no sideways scroll at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const form of ["every", "branching", "sections"]) {
      await open(page, `form=${form}`);
      await expect(page.getByRole("button", { name: /^(Next|Submit)$/ })).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, form).toBeLessThanOrEqual(0);
    }
  });
}

test("app does not serve /dev/form in a production build", async ({ page }) => {
  const res = await page.goto("http://localhost:4301/dev/form");
  expect(res?.status()).toBe(404);
});
