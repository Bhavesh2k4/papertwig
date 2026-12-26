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

// Phase 8 slice 5b: a response that ticked the Testimonial permission box becomes a
// testimonial, once, from the answers the owner picks; one left unticked cannot.

const app = "http://localhost:4301";

async function send(context: Parameters<typeof visit>[0], url: string, agree: boolean) {
  const visitor = await visit(context, url, PHONE);
  const next = visitor.getByRole("button", { name: "Next" });
  await visitor.getByLabel("What did you like?").fill("It saved me a week of work.");
  await next.click();
  await visitor.getByLabel("Your name").fill("Ada Lovelace");
  await next.click();
  await visitor.getByRole("radio", { name: "5 of 5" }).click();
  await next.click();
  if (agree) await visitor.getByRole("checkbox", { name: "I agree" }).check();
  await humanChecked(visitor);
  await visitor.getByRole("button", { name: "Submit" }).click();
  await expect(visitor.getByRole("heading", { name: "Thank you" })).toBeVisible();
  await visitor.close();
}

test("a ticked response becomes a testimonial once; an unticked one cannot", async ({
  page,
  context,
}) => {
  await signIn(page);
  const { host, formUrl } = await newForm(page, "Review");
  await addQuestion(page, "Long text", "What did you like?");
  await addQuestion(page, "Short text", "Your name");
  await addQuestion(page, "Rating", "How many stars?");
  await pickType(page, "Testimonial permission");
  await saved(page);
  await publish(page);
  const formId = formIdOf(formUrl);

  await send(context, `${host}/review`, true);
  await send(context, `${host}/review`, false);
  // As Verify email leaves it once the code was right (verified-purchase.spec.ts types one).
  await query("update submission set proved_email = 'ada@example.test' where form_id = $1", [
    formId,
  ]);
  const [yes, no] = await query<{ id: string; created_at: Date }>(
    "select id, created_at from submission where form_id = $1 order by created_at",
    [formId],
  );

  // Unticked: the card says so, with nothing to press.
  await page.goto(`${FORMS}/${formId}/responses/${no?.id}`);
  const card = page.getByRole("heading", { name: "Testimonial", exact: true });
  await expect(card).toBeVisible();
  await expect(
    page.getByText("They did not give permission to publish this as a testimonial."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Make a testimonial" })).toHaveCount(0);

  // Ticked: the clear answers are chosen already, each shown as it will be used.
  await page.goto(`${FORMS}/${formId}/responses/${yes?.id}`);
  await page.getByRole("button", { name: "Make a testimonial" }).click();
  const dialog = page.getByRole("dialog", { name: "Make a testimonial" });
  const words = dialog.getByRole("group", { name: "Their words" });
  await expect(words.getByRole("checkbox", { name: /What did you like/ })).toBeChecked();
  await expect(words.getByRole("checkbox", { name: /Your name/ })).not.toBeChecked();
  await expect(dialog.getByLabel("Their name")).toHaveValue("q2");
  await expect(dialog.getByLabel("Their role (optional)")).toHaveValue("");
  await expect(dialog.getByLabel("Rating (optional)")).toHaveValue("q3");
  await expect(dialog.getByText("It saved me a week of work.")).toBeVisible();
  await expect(dialog.getByText("5 of 5 stars")).toBeVisible();
  // Without a rating it can still be made; without their words it cannot.
  await dialog.getByLabel("Rating (optional)").selectOption({ label: "None" });
  await expect(dialog.getByRole("button", { name: "Make testimonial" })).toBeEnabled();
  await dialog.getByLabel("Rating (optional)").selectOption("q3");
  await words.getByText("What did you like?").click();
  await expect(dialog.getByRole("button", { name: "Make testimonial" })).toBeDisabled();
  // Several answers may be ticked: each is its own paragraph, in the form's order.
  await words.getByText("Your name").click();
  await words.getByText("What did you like?").click();
  await dialog.getByRole("button", { name: "Make testimonial" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("This response is already a testimonial.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Make a testimonial" })).toHaveCount(0);

  const rows = await query<{
    source: string;
    status: string;
    text: string;
    author_name: string;
    author_role: string | null;
    rating: number;
    consent_at: Date;
    consent_by: string | null;
  }>(
    `select source, status, text, author_name, author_role, rating, consent_at, consent_by
       from testimonial where submit_key = $1`,
    [yes?.id],
  );
  expect(rows).toEqual([
    {
      source: "response",
      status: "pending",
      text: "It saved me a week of work.\n\nAda Lovelace",
      author_name: "Ada Lovelace",
      author_role: null,
      rating: 5,
      consent_at: yes?.created_at,
      consent_by: null,
    },
  ]);

  // It waits in the project's queue, marked where it came from.
  await page.getByRole("link", { name: "Open Testimonials" }).click();
  await expect(page).toHaveURL(new RegExp(`^${app}/dashboard/projects/[^/]+/testimonials`));
  await expect(page.getByText("It saved me a week of work.")).toBeVisible();
  await expect(page.getByText("From a form response")).toBeVisible();
  await expect(page.getByText("Verified email")).toBeVisible();
});
