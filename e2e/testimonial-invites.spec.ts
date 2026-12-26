import { expect, type Page, test } from "@playwright/test";
import { importHmacKey } from "../packages/core/src/file-link.ts";
import { inviteLinks } from "../packages/core/src/testimonial-invite.ts";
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
import { app, localEnv, uniqueIp } from "./sign-in-helpers";

// Phase 10: invites by email to leave a testimonial. The owner invites; the customer's own link
// needs no code for their email and marks them as replied; another unsubscribes. No email is
// sent here: the jobs Worker's part is its own tests (apps/jobs testimonial-invite.test.ts, db
// testimonial-invite.db.test.ts), and the links are signed as it signs them.

const OF = "(select id from project where slug = $1)";

async function project(page: Page): Promise<string> {
  await signIn(page);
  const slug = `e2e-${crypto.randomUUID().slice(0, 8)}`;
  await page.goto(`${app}/dashboard/projects`);
  await openNewProject(page);
  await projectName(page).fill("Acme");
  await projectAddress(page).fill(slug);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/projects/${slug}`);
  return slug;
}

test("the owner invites customers; one replies by their own link, another unsubscribes", async ({
  page,
  context,
}) => {
  test.slow();
  const slug = await project(page);
  const invites = `${app}/dashboard/projects/${slug}/testimonials/invites`;
  const inviteButton = page.getByRole("button", { name: "Invite customers" });

  // Paid, and only with a page to send people to.
  await page.goto(invites, { waitUntil: "networkidle" });
  await expect(page.getByRole("link", { name: "Upgrade for invites by email" })).toBeVisible();
  await expect(inviteButton).toHaveCount(0);
  await subscribe(page);
  await page.goto(invites, { waitUntil: "networkidle" });
  await expect(inviteButton).toHaveCount(0);
  await page.getByRole("button", { name: "Turn on your page" }).click();
  await inviteButton.click();

  const panel = page.getByRole("dialog", { name: "Invite customers" });
  const to = panel.getByLabel("Email addresses");
  await expect(panel.getByLabel("Message")).toHaveValue(/Thank you for using Acme/);
  await to.fill("Ada <Ada@example.test>, grace@example");
  await panel.getByRole("button", { name: "Invite 1 customer" }).click();
  await expect(panel.getByText("Not an email address: grace@example.")).toBeVisible();
  await expect(panel.getByText("Tick the box to confirm they are your customers.")).toBeVisible();
  await to.fill("Ada <Ada@example.test>, grace@example.test\nlin@example.test");
  await panel.getByRole("checkbox").click();
  await panel.getByRole("button", { name: "Invite 3 customers" }).click();
  // The first ones too: the panel stays, and says so.
  await expect(panel.getByText("3 invites added.")).toBeVisible();
  await expect(to).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(page.getByText("Waiting to send")).toHaveCount(3);
  await page.getByRole("button", { name: "Remove lin@example.test" }).click();
  await expect(page.getByText("lin@example.test")).toHaveCount(0);

  // As once they were sent, with payments connected so the page asks for an email.
  await query(`update testimonial_invite set sent_at = now() where project_id = ${OF}`, [slug]);
  await query(
    `insert into payment_connection (id, workspace_id, project_id, provider, secret, key_end)
     select gen_random_uuid(), workspace_id, id, 'stripe', '{}', '4f2a' from project where slug = $1`,
    [slug],
  );
  const key = await importHmacKey(localEnv().VOTER_KEY ?? "", "VOTER_KEY");
  const origin = `http://${slug}.localhost:4302`;
  const linksOf = async (email: string) => {
    const [row] = await query<{ id: string }>(
      `select id from testimonial_invite where email = $2 and project_id = ${OF}`,
      [slug, email],
    );
    return inviteLinks(key, origin, row?.id ?? "");
  };

  const visitor = await context.newPage();
  const ip = uniqueIp();
  await visitor.route(`${origin}/**`, (route) =>
    route.continue({ headers: { ...route.request().headers(), "cf-connecting-ip": ip } }),
  );
  await visitor.setViewportSize(PHONE);
  const ada = await linksOf("ada@example.test");
  const form = visitor.getByTestId("testimonial-form");
  const email = form.getByLabel(/^Email you paid with/);

  // An altered link is just the page.
  await visitor.goto(`${ada.reply}x`, { waitUntil: "networkidle" });
  await expect(email).toHaveValue("");

  await visitor.goto(ada.reply, { waitUntil: "networkidle" });
  await expect(email).toHaveValue("ada@example.test");
  await expect(form.getByText("Email confirmed")).toBeVisible();
  // Another address is not proved by this link.
  await email.fill("grace@example.test");
  await expect(form.getByRole("button", { name: "Send code" })).toBeVisible();
  await email.fill("ada@example.test");
  await form.getByLabel("5 of 5 stars").check();
  await form.getByLabel("Your testimonial").fill("Worth every penny.");
  await form.getByLabel("Your name").fill("Ada Lovelace");
  await form.getByLabel(/^I agree to Acme publishing/).check();
  await humanChecked(visitor);
  await form.getByRole("button", { name: "Send testimonial" }).click();
  await expect(visitor.getByRole("heading", { name: "Thank you!" })).toBeVisible();
  expect(
    await query(`select author_email from testimonial where project_id = ${OF}`, [slug]),
  ).toEqual([{ author_email: "ada@example.test" }]);

  // Opening the unsubscribe link changes nothing; its button does.
  const grace = await linksOf("grace@example.test");
  const stopped = () =>
    query(
      `select email from testimonial_invite where unsubscribed_at is not null and project_id = ${OF}`,
      [slug],
    );
  await visitor.goto(grace.stop);
  await expect(visitor.getByRole("heading", { name: "Stop emails from Acme?" })).toBeVisible();
  expect(await stopped()).toEqual([]);
  await visitor.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(visitor.getByRole("heading", { name: "You're unsubscribed" })).toBeVisible();
  expect(await stopped()).toEqual([{ email: "grace@example.test" }]);
  await visitor.goto(`${grace.stop}x`);
  await expect(visitor.getByRole("heading", { name: "This link isn't valid" })).toBeVisible();

  await page.goto(invites, { waitUntil: "networkidle" });
  await expect(page.getByText("Unsubscribed", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: /^Replied/ }).click();
  await expect(page).toHaveURL(`${invites}?show=replied`);
  await expect(page.getByText("ada@example.test")).toBeVisible();
  await expect(page.getByText("grace@example.test")).toHaveCount(0);

  // Nothing left for a jobs Worker run on this computer later.
  await query(`delete from testimonial_invite where project_id = ${OF}`, [slug]);
});
