import { expect, type Page, test } from "@playwright/test";
import { PHONE, query, signIn, subscribe, userIdOf } from "./form-helpers";
import { app, magicLinkFor, sealedLinkFor, uniqueEmail } from "./sign-in-helpers";

// Phase 6b slice 3b: invites. The owner invites from Settings › People; the email (read
// from the outbox here) holds a link that works once, for 7 days, only for the invited
// address. The server's checks are in packages/db/src/invite.db.test.ts; these walk the
// pages. Free's "needs Starter or Pro" is in shell.spec.ts.

const menuButton = (page: Page) => page.getByTestId("sidebar-workspace");

// Priya on Starter, her workspace named, on Settings › People.
async function owner(page: Page) {
  await signIn(page);
  await subscribe(page);
  await query(
    `update organization set name = 'Priya Co' where id in
       (select organization_id from member where user_id = $1 and role = 'owner')`,
    [await userIdOf(page)],
  );
  await page.goto(`${app}/dashboard/settings/people`);
}

async function invite(page: Page, email: string) {
  await page.getByRole("textbox", { name: "Email to invite" }).fill(email);
  await page.getByRole("button", { name: "Invite", exact: true }).click();
  await expect(page.getByText("Invite sent.")).toBeVisible();
  // "Invite sent." stays from an earlier send: wait for this address in the list.
  await expect(page.getByRole("button", { name: `Cancel invite to ${email}` })).toBeVisible();
}

test("an invite joins the invited address once", async ({ page, browser }) => {
  await owner(page);
  const email = uniqueEmail("e2e-invitee");
  await invite(page, email);
  await expect(page.getByText("1 of 3 seats used")).toBeVisible();
  const link = await sealedLinkFor("workspace.invite", email);

  // Someone else signed in: nothing to join. Logging out comes back to the invite.
  const sam = await (await browser.newContext()).newPage();
  await signIn(sam);
  await sam.goto(link);
  await expect(sam.getByRole("heading", { name: "This invite is for someone else" })).toBeVisible();
  await expect(sam.getByRole("button", { name: /^Join/ })).toHaveCount(0);
  await sam.getByRole("button", { name: "Log out" }).click();
  await expect(sam).toHaveURL(link);

  // Signed out: a sign-in link to the invited address, which comes back here to join.
  await expect(sam.getByRole("heading", { name: "Join Priya Co" })).toBeVisible();
  await sam.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(sam.getByRole("status")).toContainText(`we sent a sign-in link to ${email}`);
  await sam.goto(await magicLinkFor(email));
  await expect(sam).toHaveURL(link);
  await sam.getByRole("button", { name: "Join Priya Co" }).click();
  await expect(sam).toHaveURL(`${app}/dashboard/projects`);
  await expect(menuButton(sam)).toContainText("Priya Co");

  // Used once: the link has ended, and the owner sees a member, not an invite.
  await sam.goto(link);
  await expect(sam.getByRole("heading", { name: "This invite has ended" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "2 people" })).toBeVisible();
  await expect(page.getByText("Invited", { exact: true })).toHaveCount(0);
  await expect(page.getByText("1 of 3 seats used")).toBeVisible();
});

test("390px: the owner resends and cancels an invite", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await owner(page);
  const email = uniqueEmail("e2e-invitee");
  await invite(page, email);
  const first = await sealedLinkFor("workspace.invite", email);
  const resend = page.getByRole("button", { name: `Resend invite to ${email}` });

  // Not again within the hour.
  await resend.click();
  await expect(page.getByText("An invite went to that address within the hour.")).toBeVisible();

  // An hour later: a new link, and the old one stops working.
  await query("update invitation set sent_at = now() - interval '2 hours' where email = $1", [
    email,
  ]);
  await resend.click();
  await expect(page.getByRole("button", { name: `Sent invite to ${email}` })).toBeVisible();
  await expect.poll(() => sealedLinkFor("workspace.invite", email)).not.toBe(first);
  const second = await sealedLinkFor("workspace.invite", email);
  await page.goto(first);
  await expect(page.getByRole("heading", { name: "This invite has ended" })).toBeVisible();

  // Cancelled: gone from the list, and its link has ended too.
  await page.goto(`${app}/dashboard/settings/people`);
  await page.getByRole("button", { name: `Cancel invite to ${email}` }).click();
  await expect(page.getByText(email)).toHaveCount(0);
  await expect(page.getByText("0 of 3 seats used")).toBeVisible();
  await page.goto(second);
  await expect(page.getByRole("heading", { name: "This invite has ended" })).toBeVisible();
});

// Phase 6b slice 4: extra seats. Full on Starter, People links to the Plan page; an extra
// seat (set here as Dodo's webhook would) lets one more in. The Plan page's counter says
// what fewer seats do; nothing here reaches Dodo (fewer is priced from our own record).
test("an extra seat makes room for one more invite", async ({ page }) => {
  await owner(page);
  for (let i = 0; i < 3; i++) await invite(page, uniqueEmail("e2e-invitee"));
  await expect(page.getByText("3 of 3 seats used")).toBeVisible();
  await expect(page.getByRole("link", { name: "Add a seat" })).toHaveAttribute(
    "href",
    "/dashboard/settings/plan",
  );

  await query(
    "update subscription set extra_seats = 1, interval = 'monthly', current_period_end = $2 where user_id = $1",
    [await userIdOf(page), "2027-01-16T00:00:00Z"],
  );
  await page.reload();
  await expect(page.getByText("3 of 4 seats used")).toBeVisible();
  await invite(page, uniqueEmail("e2e-invitee"));
  await expect(page.getByText("4 of 4 seats used")).toBeVisible();

  await page.goto(`${app}/dashboard/settings/plan`);
  const main = page.getByRole("main");
  await expect(
    main.getByText(
      "Starter includes 3 seats for people you invite. You have 1 more, at $10.00 a month each.",
    ),
  ).toBeVisible();
  const seats = main.getByRole("group", { name: "Extra seats" });
  await seats.getByRole("button", { name: "One fewer" }).click();
  await main.getByRole("button", { name: "Save extra seats" }).click();
  const fewer = page.getByRole("dialog", { name: "Change to 0 extra seats?" });
  await expect(fewer).toContainText(
    "1 fewer from your renewal on 16 January 2027; until then every one keeps working.",
  );
  await expect(fewer).toContainText("Everyone already in your workspaces stays.");
  await fewer.getByRole("button", { name: "Cancel" }).click();
});
