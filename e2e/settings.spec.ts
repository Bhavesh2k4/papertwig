import { expect, type Page, type Request, test } from "@playwright/test";
import {
  openNewProject,
  openWith,
  projectAddress,
  projectName,
  query,
  subscribe,
} from "./form-helpers";
import { app, magicLinkFor, requestLink, uniqueEmail, uniqueIp } from "./sign-in-helpers";

// Phase 2 slice 5: profile name (Account since Phase 5b item 5), workspace name, export (JSON), delete workspace,
// and another user or another site replaying those requests. Each test signs in a new
// user, so it starts with an empty "My workspace".

const SETTINGS = `${app}/dashboard/settings`;
const PROJECTS = `${app}/dashboard/projects`;
const EXPORT = `${SETTINGS}/export`;
const ACCOUNT = `${app}/dashboard/account`;

async function signIn(page: Page): Promise<string> {
  const ip = uniqueIp();
  await page.setExtraHTTPHeaders({ "cf-connecting-ip": ip });
  const email = uniqueEmail("e2e-settings");
  expect((await requestLink(page.request, email, ip)).status()).toBe(303);
  await page.goto(await magicLinkFor(email));
  await expect(page).toHaveURL(PROJECTS);
  return email;
}

const newSlug = () => `e2e-${crypto.randomUUID().slice(0, 8)}`;

async function createProject(page: Page, name: string, slug: string): Promise<void> {
  await page.goto(PROJECTS);
  await openNewProject(page);
  await projectName(page).fill(name);
  await projectAddress(page).fill(slug);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(`${PROJECTS}/${slug}`);
}

async function saveName(page: Page, label: string, value: string): Promise<void> {
  const field = page.getByLabel(label, { exact: true });
  const form = page.locator("form").filter({ has: field });
  await form.getByLabel(label, { exact: true }).fill(value);
  // No Save button: Enter (or leaving the field) saves.
  await form.getByLabel(label, { exact: true }).press("Enter");
}

const sidebarWorkspace = (page: Page) => page.getByTestId("sidebar-workspace");

// Holds back the next Server Action post from this page, so it never runs, and returns it.
async function holdNextPost(page: Page, act: () => Promise<void>): Promise<Request> {
  let held: Request | undefined;
  await page.route(`${SETTINGS}**`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    held = route.request();
    await route.abort();
  });
  await act();
  await expect.poll(() => held).toBeDefined();
  await page.unrouteAll();
  if (!held) throw new Error("Request was not captured");
  return held;
}

async function replay(page: Page, req: Request, origin: string, body?: Buffer) {
  const headers = { ...(await req.allHeaders()), origin };
  delete headers.cookie;
  delete headers["content-length"];
  return page.request.post(req.url(), {
    headers,
    data: body ?? req.postDataBuffer() ?? undefined,
    maxRedirects: 0,
  });
}

test("profile and workspace names save, show in the sidebar and survive a reload", async ({
  page,
}) => {
  const email = await signIn(page);
  const account = page.getByTestId("sidebar-account");
  const toAccount = page.getByRole("menuitem", { name: "Account" });
  await openWith(account, toAccount);
  await toAccount.click();
  await expect(page).toHaveURL(ACCOUNT);
  await expect(page).toHaveTitle("Account · Papertwig");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Account");
  await expect(page.getByText("You have signed in with this address.")).toBeVisible();
  // A magic-link account has no name yet, so the account menu shows the email.
  await expect(account).toHaveAttribute("title", email);
  await expect(account).toHaveText(`Account: ${email}`);

  // Every account has a picture: a DiceBear avatar drawn on the server, no outside fetch.
  await expect(account.locator("img")).toHaveAttribute("src", /^data:image\/svg\+xml/);

  await saveName(page, "Name", "   ");
  await expect(page.getByText("Enter a name.")).toBeVisible();
  await expect(page.getByLabel("Name", { exact: true })).toHaveAttribute("aria-invalid", "true");

  await saveName(page, "Name", "Ada Lovelace");
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await expect(account).toHaveAttribute("title", `Ada Lovelace (${email})`);
  await expect(account).toHaveText("Account: Ada Lovelace");

  await page.goto(SETTINGS);
  await expect(page).toHaveTitle("Settings · Papertwig");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await expect(sidebarWorkspace(page)).toContainText("My workspace");
  await saveName(page, "Workspace name", "Analytical Engines 🐦");
  await expect(sidebarWorkspace(page)).toContainText("Analytical Engines 🐦");

  await page.reload();
  await expect(page.getByLabel("Workspace name")).toHaveValue("Analytical Engines 🐦");
  await page.goto(ACCOUNT);
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Ada Lovelace");
  await expect(account).toHaveAttribute("title", `Ada Lovelace (${email})`);
});

test("the tabs: Plan and usage shows the plan, what is used and the plans to compare", async ({
  page,
}) => {
  await signIn(page);
  await createProject(page, "Counted", newSlug());
  await page.goto(SETTINGS);
  const tabs = page.getByRole("navigation", { name: "Settings sections" });
  await expect(tabs.getByRole("link", { name: "General" })).toHaveAttribute("aria-current", "page");
  await tabs.getByRole("link", { name: "Plan and usage" }).click();
  await expect(page).toHaveURL(`${SETTINGS}/plan`);
  await expect(page).toHaveTitle("Plan and usage · Papertwig");
  await expect(page.getByText("Your current plan")).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Projects" })).toBeVisible();
  const main = page.getByRole("main");
  // A new workspace is on Free (Phase 6).
  await expect(main.getByText("1 / 1", { exact: true })).toBeVisible();
  await expect(main.getByText("0 / 1,000", { exact: true })).toBeVisible();

  // Free, Starter and Pro side by side, Annual chosen; Free is current, both others offered.
  const card = (name: string) => main.getByRole("region", { name, exact: true });
  await expect(card("Free").getByText("Current plan")).toBeVisible();
  await expect(main.getByText("Current plan", { exact: true })).toHaveCount(1);
  await expect(page.getByRole("radio", { name: "Annual" })).toBeChecked();
  await expect(card("Starter").getByText("$120", { exact: true })).toBeVisible();
  await expect(card("Starter")).toContainText("$10 a month, billed yearly");
  await expect(card("Pro").getByText("$290", { exact: true })).toBeVisible();
  await expect(card("Free").getByRole("button")).toHaveCount(0);
  await expect(card("Starter").getByRole("button", { name: "Upgrade to Starter" })).toBeVisible();
  await expect(card("Pro").getByRole("button", { name: "Upgrade to Pro" })).toBeVisible();
  // The owner's nine rows (2026-12-24), what more costs, and the rest a click away.
  await expect(card("Free").getByRole("term")).toHaveCount(9);
  await expect(card("Pro")).toContainText("25,000");
  await expect(main).toContainText(
    "Another teammate is $3 a month or $25 a year (Starter and Pro).",
  );
  await expect(main.getByRole("link", { name: "See fair use" })).toHaveAttribute(
    "href",
    "/fair-use",
  );
  await expect(main.getByRole("region", { name: "Fair use" })).toContainText(
    "Page views this month",
  );
  await expect(main.getByText("Emails this month")).toHaveCount(0);
  // No billing account before a first checkout, so no Manage billing.
  await expect(main.getByRole("button", { name: "Manage billing" })).toHaveCount(0);
  // Who takes the money, and the policies an upgrade agrees to (Phase 6 slice 3).
  await expect(main).toContainText("Dodo Payments, our merchant of record");
  await expect(main.getByRole("link", { name: "terms" })).toHaveAttribute("href", "/terms");
  await expect(main.getByRole("link", { name: "refund policy" })).toHaveAttribute(
    "href",
    "/refunds",
  );

  await page.setViewportSize({ width: 1440, height: 1500 });
  await page.screenshot({ path: "test-results/plan-1440.png" });

  // Monthly by keyboard.
  await page.getByRole("radio", { name: "Annual" }).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("radio", { name: "Monthly" })).toBeChecked();
  await expect(card("Starter").getByText("$12", { exact: true })).toBeVisible();
  await expect(card("Pro").getByText("$29", { exact: true })).toBeVisible();
  await expect(card("Starter")).not.toContainText("billed yearly");

  // On a phone the plans stack, with nothing wider than the screen.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(card("Pro").getByRole("button", { name: "Upgrade to Pro" })).toBeVisible();
  await page.screenshot({ path: "test-results/plan-390.png", fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

// Phase 6 slice 4: a subscriber switches in place of upgrading. The subscription is made
// through SQL with an id Dodo doesn't know, so these stop before anything asks Dodo: the
// dialog's date for a switch down comes from our own record. Real switches are tried on
// preview in Dodo's test mode.
const RENEWS = "2027-01-16T00:00:00Z";

test("a subscriber switches plan or interval in place of upgrading", async ({ page }) => {
  await signIn(page);
  const userId = await subscribe(page, "starter");
  await query("update subscription set current_period_end = $2 where user_id = $1", [
    userId,
    RENEWS,
  ]);
  await page.goto(`${SETTINGS}/plan`);
  const main = page.getByRole("main");
  const card = (name: string) => main.getByRole("region", { name, exact: true });
  await expect(
    main.getByText("Your current plan · Billed monthly · renews 16 January 2027"),
  ).toBeVisible();
  await expect(card("Starter").getByText("Current plan")).toBeVisible();
  await expect(main.getByText("0 / 10,000", { exact: true })).toBeVisible();
  // Their own interval is chosen first; nothing offers a second checkout.
  await expect(page.getByRole("radio", { name: "Monthly" })).toBeChecked();
  await expect(main.getByRole("button", { name: /^Upgrade/ })).toHaveCount(0);
  await expect(card("Starter").getByRole("button")).toHaveCount(0);
  await expect(card("Pro").getByRole("button", { name: "Switch to Pro" })).toBeEnabled();
  await expect(card("Free")).toContainText("To move to Free, cancel in Manage billing");
  await page.getByRole("radio", { name: "Annual" }).check({ force: true });
  await expect(
    card("Starter").getByRole("button", { name: "Switch to annual billing" }),
  ).toBeEnabled();

  await query("update subscription set plan_key = 'pro', interval = 'yearly' where user_id = $1", [
    userId,
  ]);
  await page.reload();
  await expect(card("Pro").getByText("Current plan")).toBeVisible();
  await expect(page.getByRole("radio", { name: "Annual" })).toBeChecked();
  await expect(page.getByRole("link", { name: "Upgrade" })).toHaveCount(0);
  // A switch down waits for the period's end, and says so before anything changes.
  await card("Starter").getByRole("button", { name: "Switch to Starter" }).click();
  const dialog = page.getByRole("dialog", { name: "Switch to Starter, billed yearly?" });
  await expect(dialog).toContainText(
    "You keep Pro, billed yearly until 16 January 2027. Then your plan moves to Starter, billed yearly",
  );
  await expect(dialog).toContainText("Nothing is charged now.");
  await expect(dialog.getByRole("button", { name: "Switch on 16 January 2027" })).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card("Pro").getByText("Current plan")).toBeVisible();
});

test("the Plan page says what is set to happen to a subscription", async ({ page }) => {
  await signIn(page);
  const userId = await subscribe(page, "pro");
  const set = (sql: string) =>
    query(`update subscription set ${sql} where user_id = $1`, [userId]).then(() => page.reload());
  await page.goto(`${SETTINGS}/plan`);
  const main = page.getByRole("main");
  const card = (name: string) => main.getByRole("region", { name, exact: true });

  await set(`current_period_end = '${RENEWS}', cancel_at_period_end = true`);
  await expect(main.getByRole("status")).toContainText(
    "Your Pro plan ends on 16 January 2027. This workspace then moves to Free; nothing is deleted.",
  );
  await expect(main.getByRole("button", { name: "Keep Pro" })).toBeVisible();
  await expect(main.getByText("Billed monthly · ends 16 January 2027")).toBeVisible();
  await expect(
    main.getByText("Your plan is set to end. Keep it first, then switch."),
  ).toBeVisible();
  await expect(card("Starter").getByRole("button", { name: "Switch to Starter" })).toBeDisabled();

  await set(
    `cancel_at_period_end = false, scheduled_plan_key = 'starter',
     scheduled_interval = 'monthly', scheduled_at = '${RENEWS}', scheduled_extra_domains = 0,
     scheduled_extra_seats = 0`,
  );
  await expect(main.getByRole("status")).toContainText(
    "Your plan moves to Starter, billed monthly on 16 January 2027. You keep Pro until then.",
  );
  await expect(main.getByRole("button", { name: "Keep Pro" })).toBeVisible();
  await expect(card("Starter").getByRole("button", { name: "Switch to Starter" })).toBeEnabled();

  // A failed payment: Pro for a week from the first failure (owner, 2026-12-16). The
  // failure is dated so the week's end is a known day.
  await set(
    `status = 'past_due', payment_failed_at = '2030-01-22T10:00:00Z', scheduled_plan_key = null,
     scheduled_interval = null, scheduled_at = null, scheduled_extra_domains = null,
     scheduled_extra_seats = null`,
  );
  await expect(main.getByRole("alert")).toContainText(
    "Your payment didn’t go through. You keep Pro until 29 January 2030; update your card in Manage billing to carry on.",
  );
  await expect(card("Pro").getByText("Current plan")).toBeVisible();
  await expect(card("Starter").getByRole("button", { name: "Switch to Starter" })).toBeDisabled();

  // After the week: Free, nothing deleted, no second checkout offered.
  await set("status = 'on_hold', payment_failed_at = now() - interval '8 days'");
  await expect(main.getByRole("alert")).toContainText(
    "Your payment didn’t go through, so this workspace is on Free. Nothing is deleted.",
  );
  await expect(card("Free").getByText("Current plan")).toBeVisible();
  await expect(main.getByRole("button", { name: /^Upgrade/ })).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Keep Pro" })).toHaveCount(0);
});

// Owner, 2026-12-16: a switch up gives the new plan while its payment processes (Indian cards
// and UPI wait about two days at the bank), and the old plan back if the payment fails.
test("an upgrade waiting for its payment, and one whose payment failed", async ({ page }) => {
  await signIn(page);
  const userId = await subscribe(page, "starter");
  const set = (sql: string) =>
    query(`update subscription set ${sql} where user_id = $1`, [userId]).then(() => page.reload());
  await page.goto(`${SETTINGS}/plan`);
  const main = page.getByRole("main");
  const card = (name: string) => main.getByRole("region", { name, exact: true });

  await set(
    `pending_plan_key = 'pro', pending_interval = 'yearly', pending_payment_id = 'pay_e2e',
     pending_since = now()`,
  );
  await expect(main.getByRole("status")).toContainText(
    "Switching to Pro, billed yearly: your payment is processing. Indian cards and UPI can take up to 2 days. You have Pro meanwhile; if the payment doesn’t go through, you’ll be back on Starter, billed monthly.",
  );
  // Pro's limits at once, and no other switch until the payment settles.
  await expect(card("Pro").getByText("Current plan")).toBeVisible();
  await expect(main.getByText("0 / 25,000", { exact: true })).toBeVisible();
  await expect(main.getByText(/Your last change is waiting for its payment/)).toBeVisible();
  await page.getByRole("radio", { name: "Annual" }).check({ force: true });
  await expect(
    card("Starter").getByRole("button", { name: "Switch to annual billing" }),
  ).toBeDisabled();

  await set(
    `pending_plan_key = null, pending_interval = null, pending_payment_id = null,
     pending_since = null, upgrade_failed_plan_key = 'pro', upgrade_failed_at = now()`,
  );
  await expect(main.getByRole("alert")).toContainText(
    "Your switch to Pro didn’t go through, so you’re still on Starter, billed monthly. Nothing was charged.",
  );
  await expect(card("Starter").getByText("Current plan")).toBeVisible();
  await expect(main.getByText("0 / 10,000", { exact: true })).toBeVisible();
  await expect(card("Pro").getByRole("button", { name: "Switch to Pro" })).toBeEnabled();
});

test("a first payment still processing gives its plan meanwhile", async ({ page }) => {
  await signIn(page);
  const userId = await subscribe(page, "pro");
  await query(
    "update subscription set status = 'pending', status_since = now() where user_id = $1",
    [userId],
  );
  await page.goto(`${SETTINGS}/plan`);
  const main = page.getByRole("main");
  await expect(main.getByRole("status")).toContainText(
    "Your payment for Pro is processing. Indian cards and UPI can take up to 2 days. You have Pro meanwhile.",
  );
  await expect(
    main.getByRole("region", { name: "Pro", exact: true }).getByText("Current plan"),
  ).toBeVisible();
  await expect(main.getByRole("button", { name: /^Upgrade/ })).toHaveCount(0);
});

test("the sidebar's Upgrade leads to the plans", async ({ page }) => {
  await signIn(page);
  await page.goto(PROJECTS);
  await page.getByRole("link", { name: "Upgrade" }).first().click();
  await expect(page).toHaveURL(`${SETTINGS}/plan`);
});

test("export downloads this workspace's data as JSON, and only this workspace's", async ({
  page,
  browser,
}) => {
  const email = await signIn(page);
  const slug = newSlug();
  await createProject(page, "Launch page", slug);
  await page.goto(SETTINGS);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Export everything" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^papertwig-export-\d{4}-\d{2}-\d{2}\.json$/);

  const res = await page.request.get(EXPORT);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("application/json");
  expect(res.headers()["cache-control"]).toBe("no-store");
  expect(res.headers()["content-disposition"]).toMatch(/^attachment; filename="papertwig-/);
  const data = await res.json();
  expect(data.workspace).toMatchObject({ name: "My workspace", plan: "free" });
  expect(data.members).toEqual([expect.objectContaining({ email, role: "owner" })]);
  expect(data.projects).toEqual([
    expect.objectContaining({ name: "Launch page", address: `${slug}.localhost:4302` }),
  ]);
  expect(JSON.stringify(data)).not.toMatch(/token|session|password/i);

  // Another user's export has none of A's data.
  const other = await browser.newContext();
  const pageB = await other.newPage();
  await signIn(pageB);
  const theirs = await (await pageB.request.get(EXPORT)).text();
  expect(theirs).not.toContain(slug);
  expect(theirs).not.toContain(email);
  await other.close();
});

test("export needs a session", async ({ playwright }) => {
  const anon = await playwright.request.newContext();
  const res = await anon.get(EXPORT, { maxRedirects: 0 });
  expect([302, 303, 307]).toContain(res.status());
  expect(res.headers().location).toMatch(/\/sign-in$/);
  await anon.dispose();
});

test("delete needs the exact name, then leaves a new empty workspace", async ({ page }) => {
  await signIn(page);
  await page.goto(SETTINGS);
  await saveName(page, "Workspace name", "Doomed Co");
  await expect(sidebarWorkspace(page)).toContainText("Doomed Co");
  const slug = newSlug();
  await createProject(page, "Doomed project", slug);
  await page.goto(SETTINGS);

  await page.getByRole("button", { name: "Delete workspace" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete Doomed Co?" });
  await dialog.getByLabel("Type “Doomed Co” to confirm").fill("doomed co");
  await dialog.getByRole("button", { name: "Delete workspace" }).click();
  await expect(dialog.getByText("Type the workspace name exactly as shown")).toBeVisible();
  await expect(dialog.getByLabel("Type “Doomed Co” to confirm")).toHaveValue("doomed co");

  await dialog.getByLabel("Type “Doomed Co” to confirm").fill("Doomed Co");
  await dialog.getByRole("button", { name: "Delete workspace" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/projects`);
  await expect(sidebarWorkspace(page)).toContainText("My workspace");

  await page.goto(PROJECTS);
  await expect(page.getByRole("heading", { name: "Create your first project" })).toBeVisible();
  // The address is free again at once.
  await createProject(page, "Reborn", slug);
});

test("another user replaying A's rename or delete changes only their own workspace", async ({
  page,
  browser,
}) => {
  await signIn(page);
  await page.goto(SETTINGS);
  await saveName(page, "Workspace name", "A Corp");
  await expect(sidebarWorkspace(page)).toContainText("A Corp");
  await createProject(page, "A keeps this", newSlug());
  await page.goto(SETTINGS);

  const rename = await holdNextPost(page, () => saveName(page, "Workspace name", "Renamed by A"));
  await page.reload();
  await page.getByRole("button", { name: "Delete workspace" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete A Corp?" });
  await dialog.getByLabel("Type “A Corp” to confirm").fill("A Corp");
  const del = await holdNextPost(page, () =>
    dialog.getByRole("button", { name: "Delete workspace" }).click(),
  );

  const other = await browser.newContext();
  const pageB = await other.newPage();
  await signIn(pageB);
  await createProject(pageB, "B's project", newSlug());

  // A's delete, sent with B's session: B's workspace is not called "A Corp", so nothing goes.
  const delRes = await replay(pageB, del, app);
  expect(delRes.status()).toBe(200);
  expect(await delRes.text()).toContain("Type the workspace name exactly as shown");
  await pageB.goto(PROJECTS);
  await expect(pageB.getByRole("list", { name: "Projects" })).toContainText("B's project");

  // A's rename, sent with B's session, renames B's own workspace, never A's.
  expect((await replay(pageB, rename, app)).status()).toBe(200);
  await pageB.goto(SETTINGS);
  await expect(sidebarWorkspace(pageB)).toContainText("Renamed by A");
  await other.close();

  await page.goto(SETTINGS);
  await expect(sidebarWorkspace(page)).toContainText("A Corp");
  await page.goto(PROJECTS);
  await expect(page.getByRole("list", { name: "Projects" })).toContainText("A keeps this");
});

test("a delete posted from another site is refused", async ({ page }) => {
  await signIn(page);
  await createProject(page, "Stays", newSlug());
  await page.goto(SETTINGS);
  await page.getByRole("button", { name: "Delete workspace" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete My workspace?" });
  await dialog.getByLabel("Type “My workspace” to confirm").fill("My workspace");
  const del = await holdNextPost(page, () =>
    dialog.getByRole("button", { name: "Delete workspace" }).click(),
  );

  expect((await replay(page, del, "https://evil.example")).status()).toBe(403);
  await page.goto(PROJECTS);
  await expect(page.getByRole("list", { name: "Projects" })).toContainText("Stays");
});

for (const width of [390, 1440]) {
  test(`${width}px: settings fit without sideways scrolling`, async ({ page }) => {
    await signIn(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto(SETTINGS);
    await saveName(page, "Workspace name", "A workspace with a rather long name, to wrap");
    await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBe(false);
    await page.screenshot({ path: `test-results/settings-${width}.png`, fullPage: true });
  });
}

// Coming back from checkout thanks the person only until the plan has changed; Pro's extra
// custom domains are a counter whose Save says what happens before anything changes (owner,
// 2026-12-17). Both stop before Dodo: monthly "more" and any "fewer" are priced from our
// own record, and nothing here is confirmed.
test("checkout's thanks goes once subscribed; extra domains are picked with a counter", async ({
  page,
}) => {
  await signIn(page);
  const thanks = page.getByText("Thanks. Your plan changes here as soon as the payment is");
  await page.goto(`${SETTINGS}/plan?checkout=done`);
  await expect(thanks).toBeVisible();
  const userId = await subscribe(page, "pro");
  await query(
    "update subscription set current_period_end = $2, extra_domains = 1 where user_id = $1",
    [userId, RENEWS],
  );
  await page.reload();
  await expect(
    page.getByText("Pro includes 5. You have 1 more, at $3.00 a month each."),
  ).toBeVisible();
  await expect(thanks).toHaveCount(0);

  const main = page.getByRole("main");
  const extras = main.getByRole("group", { name: "Extra custom domains" });
  const save = main.getByRole("button", { name: "Save extra custom domains" });
  await expect(extras.getByText("1", { exact: true })).toBeVisible();
  await expect(save).toBeDisabled();
  for (let i = 0; i < 6; i++) await extras.getByRole("button", { name: "One more" }).click();
  await expect(extras.getByText("7", { exact: true })).toBeVisible();
  await save.click();
  const more = page.getByRole("dialog", { name: "Change to 7 extra domains?" });
  await expect(more).toContainText(
    "6 more, free until your renewal on 16 January 2027, then $3.00 a month each with your plan. Nothing is charged now.",
  );
  await expect(more.getByRole("button", { name: "Add domains" })).toBeVisible();
  await more.getByRole("button", { name: "Cancel" }).click();
  await expect(more).toHaveCount(0);

  for (let i = 0; i < 7; i++) await extras.getByRole("button", { name: "One fewer" }).click();
  await expect(extras.getByRole("button", { name: "One fewer" })).toBeDisabled();
  await save.click();
  const fewer = page.getByRole("dialog", { name: "Change to 0 extra domains?" });
  await expect(fewer).toContainText(
    "1 fewer from your renewal on 16 January 2027; until then every one keeps working.",
  );
  await expect(fewer.getByRole("button", { name: "Remove at renewal" })).toBeVisible();
});
