import { type BrowserContext, expect, type Locator, type Page } from "@playwright/test";
import { Client } from "pg";
import { app, localEnv, magicLinkFor, requestLink, uniqueEmail, uniqueIp } from "./sign-in-helpers";

// Building and publishing a form from the dashboard, for the uploads and submit tests.
// Published forms live on the project's pages host: `http://<project>.localhost:4302` in
// the local build.

export const FORMS = `${app}/dashboard/forms`;

export const PDF = Buffer.from("%PDF-1.7\n1 0 obj << >> endobj\n%%EOF\n");

/** Signs in as a new user from a new address (each test its own workspace). */
export async function signIn(page: Page): Promise<void> {
  const ip = uniqueIp();
  await page.setExtraHTTPHeaders({ "cf-connecting-ip": ip });
  const email = uniqueEmail("e2e-forms");
  expect((await requestLink(page.request, email, ip)).status()).toBe(303);
  // A new workspace opens on Projects. Waiting for the network to settle lets the page
  // hydrate, so a click straight after sign-in is not lost.
  await page.goto(await magicLinkFor(email), { waitUntil: "networkidle" });
  await expect(page).toHaveURL(`${app}/dashboard/projects`);
}

/** The project name and address fields (the address label includes a "Permanent" tag). */
export const projectName = (page: Page) => page.getByLabel("Name", { exact: true });
export const projectAddress = (page: Page) => page.getByRole("textbox", { name: /^Address/ });

// Clicks `trigger` until `opened` shows: a click before hydration does nothing. A slow server may
// open it just before the next click, and `trigger` can be gone by then, so that click gives up.
export async function openWith(trigger: Locator, opened: Locator): Promise<void> {
  await expect(async () => {
    if (!(await opened.isVisible())) await trigger.click({ timeout: 1000 });
    await expect(opened).toBeVisible({ timeout: 1000 });
  }).toPass();
}

/** Opens the "New project" card on the projects page, unless it is open already. */
export async function openNewProject(page: Page): Promise<void> {
  const name = projectName(page);
  const link = page.getByRole("main").getByRole("link", { name: "New project" });
  // A new workspace's page has the card open; otherwise "New project" opens it.
  await expect(name.or(link).first()).toBeVisible();
  if (await name.isVisible()) return;
  await openWith(link, name);
}

/**
 * Opens the "New form" row on the forms page and returns it: from the header's link, or from
 * the empty state's while the project has no form (one of them shows).
 */
export async function openNewForm(page: Page): Promise<Locator> {
  const row = page.getByRole("form", { name: "New form" });
  await openWith(page.getByRole("link", { name: "New form", exact: true }), row);
  return row;
}

/** Opens "New waitlist" from the project's Overview, in its Forms, and returns it. */
export async function openNewWaitlist(page: Page, project: string): Promise<Locator> {
  await page.goto(`${app}/dashboard/projects/${project}`);
  const row = page.getByRole("form", { name: "New waitlist" });
  await openWith(page.getByRole("link", { name: "New waitlist" }), row);
  return row;
}

/** Takes the starter question and ending out of the form open in the builder. */
export async function clearForm(page: Page): Promise<void> {
  await query("update form set draft_schema = $2 where id = $1", [
    formIdOf(page.url()),
    '{"layout":"steps","questions":[]}',
  ]);
  await page.reload();
}

/** A new project and an empty form in it called `name`; ends in the builder. */
export async function newForm(
  page: Page,
  name: string,
): Promise<{ host: string; formUrl: string }> {
  const project = `e2e-${crypto.randomUUID().slice(0, 8)}`;
  await page.goto(`${app}/dashboard/projects`);
  await openNewProject(page);
  await projectName(page).fill("Site");
  await projectAddress(page).fill(project);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/projects/${project}`);
  await page.goto(FORMS);
  await (await openNewForm(page)).getByLabel("Name", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Create form" }).click();
  await expect(page).toHaveURL(new RegExp(`^${FORMS}/[0-9a-f-]{36}$`));
  await clearForm(page);
  return { host: `http://${project}.localhost:4302`, formUrl: page.url() };
}

export const saved = (page: Page) =>
  expect(page.locator("p[role=status][data-state]")).toHaveAttribute("data-state", "saved");

/** Adds a question from the add-question palette and names it. */
export async function addQuestion(page: Page, type: string, label: string): Promise<void> {
  await pickType(page, type);
  await page.getByLabel("Question title").fill(label);
  await saved(page);
}

/** Opens the add-question palette and picks a type. */
export async function pickType(page: Page, type: string): Promise<void> {
  const palette = page.getByRole("dialog", { name: "Add a question" });
  await openWith(page.getByRole("button", { name: "Add question" }).first(), palette);
  await palette.getByRole("option", { name: type, exact: true }).first().click();
  await expect(palette).toBeHidden();
}

/**
 * Publishes and waits until the builder says the saved draft is live. That opens Share; a wide
 * page goes back to the tab it was on.
 */
export async function publish(page: Page): Promise<void> {
  const here = page.getByRole("navigation", { name: "Form" }).locator("[aria-current=page]");
  const tab = (await here.isVisible()) ? ((await here.textContent()) ?? "").trim() : null;
  await page.getByRole("button", { name: /^Publish/ }).click();
  await expect(page.getByRole("button", { name: "Published" })).toBeVisible();
  if (tab && tab !== "Share") await openTab(page, tab);
}

/** Opens one of the builder's tabs (Build, Logic, Settings, Share) in place. */
export async function openTab(page: Page, tab: string): Promise<void> {
  await page.getByRole("navigation", { name: "Form" }).getByRole("link", { name: tab }).click();
  await expect(
    page.getByRole("navigation", { name: "Form" }).getByRole("link", { name: tab }),
  ).toHaveAttribute("aria-current", "page");
}

/** Runs one query on the local database (the e2e builds use it). */
export async function query<T extends Record<string, unknown>>(
  text: string,
  values: unknown[] = [],
): Promise<T[]> {
  const client = new Client({ connectionString: localEnv().DATABASE_URL });
  await client.connect();
  try {
    return (await client.query<T>(text, values)).rows;
  } finally {
    await client.end();
  }
}

/**
 * Puts the signed-in person on a paid plan, billed monthly, as the payment provider's webhook
 * will (Phase 6 slice 2); their workspace then has it. New accounts are on Free (DECISIONS 2026-12-16).
 * The person is found from the page's session cookie, so any spec's own sign-in works.
 * Returns their user id.
 */
export async function subscribe(page: Page, plan: "starter" | "pro" = "starter"): Promise<string> {
  const cookie = (await page.context().cookies()).find(
    (c) => c.name === "__Secure-better-auth.session_token",
  );
  const token = decodeURIComponent(cookie?.value ?? "").split(".")[0];
  if (!token) throw new Error("not signed in");
  const rows = await query<{ id: string }>(
    `insert into subscription (user_id, provider, provider_customer_id,
       provider_subscription_id, plan_key, status, interval)
     select s.user_id, 'dodo', 'cus_e2e_' || s.user_id, 'sub_e2e_' || s.user_id, $2, 'active',
       'monthly'
     from session s where s.token = $1
     returning user_id as id`,
    [token, plan],
  );
  const [row] = rows;
  if (!row || rows.length !== 1) throw new Error("no user for this session");
  return row.id;
}

/** The signed-in user's id, from the page's session cookie. */
export async function userIdOf(page: Page): Promise<string> {
  const cookie = (await page.context().cookies()).find(
    (c) => c.name === "__Secure-better-auth.session_token",
  );
  const token = decodeURIComponent(cookie?.value ?? "").split(".")[0];
  const [row] = await query<{ id: string }>("select user_id as id from session where token = $1", [
    token,
  ]);
  if (!row) throw new Error("not signed in");
  return row.id;
}

export const PHONE = { width: 390, height: 844 };

/** The form's id from its builder URL. */
export const formIdOf = (formUrl: string) => formUrl.split("/").pop() ?? "";

/** A visitor's page from its own address (rate limits are per address), once hydrated. */
export async function visit(
  context: BrowserContext,
  url: string,
  size?: typeof PHONE,
): Promise<Page> {
  const visitor = await context.newPage();
  // Only to the form's host: Cloudflare's own Turnstile requests must not carry it.
  const ip = uniqueIp();
  await visitor.route(`${new URL(url).origin}/**`, (route) =>
    route.continue({ headers: { ...route.request().headers(), "cf-connecting-ip": ip } }),
  );
  if (size) await visitor.setViewportSize(size);
  await visitor.goto(url);
  // Until React runs, the form ignores input (FormRenderer's data-ready).
  await expect(visitor.locator("form[data-ready]")).toBeVisible();
  return visitor;
}

/** Waits until Turnstile has put its token in the page (the test key passes at once). */
export async function humanChecked(visitor: Page): Promise<void> {
  await expect(visitor.locator("input[name=cf-turnstile-response]")).toHaveValue(/.+/, {
    timeout: 15_000,
  });
}

/** The UTC day `ago` days before today. */
export const day = (ago: number) =>
  new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);

/** `n` responses at noon UTC, `ago` days before today. */
export async function addResponses(formId: string, ago: number, n: number, status = "accepted") {
  await query(
    `insert into submission (id, workspace_id, created_at, form_id, version_id, answers, hidden,
       status, counted, alerted_at)
     select gen_random_uuid(), f.workspace_id, $2::timestamptz + g * interval '1 second', f.id,
       f.published_version_id, '{}', '{}', $4, true, now()
     from form f, generate_series(1, $3::int) g where f.id = $1`,
    [formId, `${day(ago)}T12:00:00Z`, n, status],
  );
}

/** One day's visits, as the hourly rollup would store them. */
export async function addVisits(
  formId: string,
  ago: number,
  views: number,
  starts: number,
  done: number,
) {
  await query(
    `insert into stats_daily (workspace_id, resource_type, resource_id, day, views, starts, completions, questions)
     select workspace_id, 'form', id, $2, $3, $4, $5, '{}' from form where id = $1`,
    [formId, day(ago), views, starts, done],
  );
}

/** Opens one of the Testimonials tab's Add forms, in its side panel. */
export async function openAdd(
  page: Page,
  way: "From a social post" | "Type it in" | "From a CSV file",
): Promise<void> {
  const item = page.getByRole("menuitem", { name: way });
  await openWith(page.getByRole("button", { name: "Add", exact: true }), item);
  await item.click();
}

/** Closes that panel: the page behind it cannot be used until then. */
export async function closeAdd(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("button", { name: "Close" })).toHaveCount(0);
}

/** Makes a testimonial wall from the Walls tab, which opens it. */
export async function newWall(page: Page, projectSlug: string, name: string): Promise<void> {
  const walls = `${app}/dashboard/projects/${projectSlug}/testimonials/walls`;
  await page.goto(walls, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "New wall" }).click();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/\/testimonials\/walls\/[0-9a-f-]{36}$/);
  await page.waitForLoadState("networkidle");
}
