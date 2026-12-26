import { expect, type Page, test } from "@playwright/test";
import { hashEmailCode } from "../packages/core/src/email-code.ts";
import {
  humanChecked,
  openNewProject,
  PHONE,
  projectAddress,
  projectName,
  query,
  signIn,
  subscribe,
} from "./form-helpers";
import { app, uniqueIp } from "./sign-in-helpers";

// Phase 10: "Verified purchase". With payments connected, the page asks for the email the
// customer paid with and takes it only once they typed the code emailed to it; the owner sees
// what was found, and disconnecting takes the mark off. Stripe is never asked here: the
// connection is a row, and the jobs Worker's answer is written as it would be (its own tests:
// apps/jobs purchase-check.test.ts, core stripe-purchase.test.ts).

const OF = "(select id from project where slug = $1)";

async function paidProject(page: Page): Promise<string> {
  await signIn(page);
  await subscribe(page);
  const slug = `e2e-${crypto.randomUUID().slice(0, 8)}`;
  await page.goto(`${app}/dashboard/projects`);
  await openNewProject(page);
  await projectName(page).fill("Acme");
  await projectAddress(page).fill(slug);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/projects/${slug}`);
  await query("update project set testimonials_open = true where slug = $1", [slug]);
  return slug;
}

const connectButton = (page: Page) => page.getByRole("button", { name: "Connect", exact: true });

const connect = (slug: string) =>
  query(
    `insert into payment_connection (id, workspace_id, project_id, provider, secret, key_end)
     select gen_random_uuid(), workspace_id, id, 'stripe', '{}', '4f2a' from project where slug = $1`,
    [slug],
  );

test("a key that isn't a restricted one is refused, and says why", async ({ page }) => {
  const slug = await paidProject(page);
  await page.goto(`${app}/dashboard/projects/${slug}/testimonials/collect`, {
    waitUntil: "networkidle",
  });
  await connectButton(page).click();
  const box = page.getByLabel("Restricted key");
  await box.fill("sk_live_notarealkey0000");
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(page.getByText("This is your secret key", { exact: false })).toBeVisible();
  await expect(box).toHaveAttribute("aria-invalid", "true");
  // Another provider: its own steps and key, and the error gone.
  await sheet.getByRole("button", { name: "Dodo Payments" }).click();
  await expect(page.getByText("This is your secret key", { exact: false })).toHaveCount(0);
  await page.getByLabel("API key", { exact: true }).fill("rk_live_notarealkey0000");
  await sheet.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(
    page.getByText("This isn't a Dodo Payments API key.", { exact: false }),
  ).toBeVisible();
  expect(await query(`select 1 from payment_connection where project_id = ${OF}`, [slug])).toEqual(
    [],
  );
});

test("a customer confirms the email they paid with; the owner sees the mark until they disconnect", async ({
  page,
  context,
}) => {
  test.slow();
  const slug = await paidProject(page);
  const url = `http://${slug}.localhost:4302/testimonial`;
  const visitor = await context.newPage();
  const ip = uniqueIp();
  await visitor.route(`${new URL(url).origin}/**`, (route) =>
    route.continue({ headers: { ...route.request().headers(), "cf-connecting-ip": ip } }),
  );
  await visitor.setViewportSize(PHONE);
  const form = visitor.getByTestId("testimonial-form");
  const email = form.getByLabel(/^Email you paid with/);

  // Asked only once payments are connected.
  await visitor.goto(url, { waitUntil: "networkidle" });
  await expect(form.getByLabel("Your name")).toBeVisible();
  await expect(email).toHaveCount(0);
  await connect(slug);
  await visitor.goto(url, { waitUntil: "networkidle" });

  await form.getByLabel("5 of 5 stars").check();
  await form.getByLabel("Your testimonial").fill("Worth every penny.");
  await form.getByLabel("Your name").fill("Ada Lovelace");
  await email.fill("Ada@Example.test");
  await form.getByLabel(/^I agree to Acme publishing/).check();
  await humanChecked(visitor);

  // Not taken on trust.
  await form.getByRole("button", { name: "Send testimonial" }).click();
  await expect(form.getByText("Confirm this email", { exact: false })).toBeVisible();
  await form.getByRole("button", { name: "Send code" }).click();
  const code = form.getByLabel(/^Enter the 6-digit code/);
  await expect(code).toBeVisible();

  // Only its hash is stored, so the test sets one it knows.
  const [sent] = await query<{ id: string }>(`select id from email_code where project_id = ${OF}`, [
    slug,
  ]);
  const id = sent?.id ?? "";
  await query("update email_code set code_hash = $1 where id = $2", [
    await hashEmailCode(id, "123456"),
    id,
  ]);
  await code.fill("000000");
  await expect(form.getByText("That code is not right.")).toBeVisible();
  await code.fill("123456");
  await expect(form.getByText("Email confirmed")).toBeVisible();
  await form.getByRole("button", { name: "Send testimonial" }).click();
  await expect(visitor.getByRole("heading", { name: "Thank you!" })).toBeVisible();

  const stored = () =>
    query(`select author_email, purchase from testimonial where project_id = ${OF}`, [slug]);
  expect(await stored()).toEqual([{ author_email: "ada@example.test", purchase: null }]);
  await query(
    `update testimonial set purchase = 'paid', purchase_id = 'ch_1', purchase_checked_at = now()
     where project_id = ${OF}`,
    [slug],
  );

  const tab = `${app}/dashboard/projects/${slug}/testimonials`;
  await page.goto(tab, { waitUntil: "networkidle" });
  const list = page.getByTestId("owner-testimonials");
  await expect(list.getByText("Verified purchase")).toBeVisible();
  await expect(list.getByText("ada@example.test")).toBeVisible();

  await page.goto(`${tab}/collect`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Disconnect" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Disconnect" }).click();
  await expect(connectButton(page)).toBeVisible();
  expect(await stored()).toEqual([{ author_email: "ada@example.test", purchase: null }]);
});
