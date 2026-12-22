import { expect, test } from "@playwright/test";
import {
  addQuestion,
  FORMS,
  formIdOf,
  humanChecked,
  newForm,
  PHONE,
  pickType,
  publish,
  query,
  saved,
  signIn,
  visit,
} from "./form-helpers";

// Phase 8 slice 5a: the Testimonial permission question in Pitcher Forms. The owner adds it
// (its statement already written), a visitor on a phone ticks "I agree" or leaves it, and
// the response reads "Ticked". Slice 5b turns a ticked response into a testimonial.

const STATEMENT = "You may publish what I wrote here as a testimonial, with my name.";

async function send(
  context: Parameters<typeof visit>[0],
  url: string,
  words: string,
  agree: boolean,
) {
  const visitor = await visit(context, url, PHONE);
  await visitor.getByLabel("What did you think?").fill(words);
  await visitor.getByRole("button", { name: "Next" }).click();
  const box = visitor.getByRole("checkbox", { name: "I agree" });
  await expect(visitor.getByText(STATEMENT)).toBeVisible();
  if (agree) {
    await box.check();
    await expect(box).toBeChecked();
  }
  await humanChecked(visitor);
  await visitor.getByRole("button", { name: "Submit" }).click();
  await expect(visitor.getByRole("heading", { name: "Thank you" })).toBeVisible();
  await visitor.close();
}

test("a visitor gives or withholds permission to publish as a testimonial", async ({
  page,
  context,
}) => {
  await signIn(page);
  const { host, formUrl } = await newForm(page, "Review");
  await addQuestion(page, "Long text", "What did you think?");
  await pickType(page, "Testimonial permission");
  await expect(page.getByLabel("Question title")).toHaveValue(STATEMENT);
  await saved(page);
  await publish(page);
  const formId = formIdOf(formUrl);

  await send(context, `${host}/review`, "Loved it.", true);
  await send(context, `${host}/review`, "Fine, keep it private.", false);

  const rows = await query<{ id: string; answers: Record<string, unknown> }>(
    "select id, answers from submission where form_id = $1 order by created_at",
    [formId],
  );
  expect(rows.map((r) => r.answers)).toEqual([
    { q1: "Loved it.", q2: true },
    { q1: "Fine, keep it private." },
  ]);

  // The owner reads it as ticked; the other one has no answer to that question.
  await page.goto(`${FORMS}/${formId}/responses/${rows[0]?.id}`);
  const answers = page.getByRole("definition");
  await expect(page.getByRole("term").filter({ hasText: STATEMENT })).toBeVisible();
  await expect(answers.filter({ hasText: "Ticked" })).toBeVisible();
  await page.goto(`${FORMS}/${formId}/responses/${rows[1]?.id}`);
  await expect(page.getByRole("term").filter({ hasText: STATEMENT })).toHaveCount(0);
});
