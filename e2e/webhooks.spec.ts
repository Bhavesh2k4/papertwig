import { expect, type Page, test } from "@playwright/test";
import {
  addQuestion,
  formIdOf,
  humanChecked,
  newForm,
  openNewForm,
  PHONE,
  publish,
  query,
  visit,
} from "./form-helpers";
import { app, magicLinkFor, requestLink, uniqueEmail, uniqueIp } from "./sign-in-helpers";

// Phase 5 slice 4: Settings › Webhooks, on Free, which has one webhook (owner, 2026-12-23).
// Endpoints with a delivery log are set up through SQL.

const SETTINGS = `${app}/dashboard/settings`;
const WEBHOOKS = `${SETTINGS}/webhooks`;
const HOOK = "https://hooks.example.com/papertwig";
// A sealed-looking secret; the page never opens it.
const SEALED = '{"v":1,"iv":"AAAAAAAAAAAAAAAA","ct":"AAAA"}';

async function signInNew(page: Page): Promise<string> {
  const ip = uniqueIp();
  await page.setExtraHTTPHeaders({ "cf-connecting-ip": ip });
  const email = uniqueEmail("e2e-webhooks");
  expect((await requestLink(page.request, email, ip)).status()).toBe(303);
  await page.goto(await magicLinkFor(email));
  await expect(page).toHaveURL(`${app}/dashboard/projects`);
  return email;
}

async function workspaceOf(email: string): Promise<string> {
  const [row] = await query<{ id: string }>(
    `select m.organization_id as id from member m join "user" u on u.id = m.user_id
     where u.email = $1`,
    [email],
  );
  if (!row) throw new Error("no workspace");
  return row.id;
}

async function addEndpoint(workspaceId: string): Promise<string> {
  const [row] = await query<{ id: string }>(
    `insert into webhook_endpoint (id, workspace_id, url, secret)
     values (gen_random_uuid(), $1, $2, $3::jsonb) returning id`,
    [workspaceId, HOOK, SEALED],
  );
  if (!row) throw new Error("no endpoint");
  return row.id;
}

async function addDelivery(
  workspaceId: string,
  endpointId: string,
  status: string,
  code: number | null,
  error: string | null,
  attempts: number,
): Promise<void> {
  await query(
    `insert into webhook_delivery (id, workspace_id, endpoint_id, event, submission_id,
       submission_created_at, status, attempts, next_attempt_at, last_status_code, last_error)
     values (gen_random_uuid(), $1, $2, 'form.response.created', gen_random_uuid(), now(), $3,
       $4, case when $3 = 'pending' then now() + interval '1 hour' end, $5, $6)`,
    [workspaceId, endpointId, status, attempts, code, error],
  );
}

test("Free adds its one webhook and sees the secret once", async ({ page }) => {
  await signInNew(page);
  await page.goto(SETTINGS);
  const tabs = page.getByRole("navigation", { name: "Settings sections" });
  await tabs.getByRole("link", { name: "Webhooks" }).click();
  await expect(page).toHaveURL(WEBHOOKS);
  await expect(page).toHaveTitle(/Webhooks/);
  await expect(tabs.getByRole("link", { name: "Webhooks" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByText("0 of 1", { exact: true })).toBeVisible();
  await page.getByLabel("Endpoint URL").fill(HOOK);
  await page.getByRole("button", { name: "Add webhook" }).click();
  await expect(page.getByTestId("webhook-secret")).toBeVisible();
  await expect(page.getByText("1 of 1", { exact: true })).toBeVisible();
  // The plan's one webhook is in use, so the form is gone.
  await expect(page.getByLabel("Endpoint URL")).toHaveCount(0);
  const card = page.getByRole("region", { name: `Webhook ${HOOK}` });
  await expect(card.getByText("Sending")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("webhook-secret")).toHaveCount(0);
  // Headers and retries are folded away until asked for (a native <details>, no script).
  await expect(page.getByText("webhook-signature")).toBeHidden();
  await page.getByText("Headers and retries").click();
  await expect(page.getByText("webhook-signature")).toBeVisible();
  await expect(page.getByText("1 min, 5 min, 30 min, 2 h, 8 h")).toBeVisible();
  // How to check a signature, in the customer docs (apps/docs).
  await expect(page.getByRole("link", { name: /How to check signatures/ })).toHaveAttribute(
    "href",
    "https://docs.papertwig.com/webhooks/verify/",
  );
});

test("an endpoint's log, turning it off, deleting it, and nothing for another workspace", async ({
  page,
  browser,
}) => {
  const email = await signInNew(page);
  const ws = await workspaceOf(email);
  const endpointId = await addEndpoint(ws);
  await addDelivery(ws, endpointId, "delivered", 204, null, 1);
  await addDelivery(ws, endpointId, "failed", 500, "http", 6);
  await addDelivery(ws, endpointId, "pending", null, "timeout", 2);

  await page.goto(WEBHOOKS);
  const card = page.getByRole("region", { name: `Webhook ${HOOK}` });
  await expect(card).toContainText(HOOK);
  await expect(card.getByText("Sending")).toBeVisible();
  const log = card.getByRole("list", { name: "Deliveries" });
  await expect(log.getByRole("listitem")).toHaveCount(3);
  await expect(log).toContainText("Delivered");
  await expect(log).toContainText("204");
  await expect(log).toContainText("500: The endpoint did not answer 2xx · 6 tries");
  await expect(log).toContainText("Waiting");
  await expect(log).toContainText("No answer within 10 seconds · 2 tries");
  // Delivered and failed can be sent again; the one still waiting cannot.
  await expect(card.getByRole("button", { name: "Send again" })).toHaveCount(2);

  await page.setViewportSize(PHONE);
  await page.screenshot({ path: "test-results/webhooks-390.png", fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: "test-results/webhooks-1440.png", fullPage: true });

  // Another workspace sees none of it.
  const otherContext = await browser.newContext();
  const other = await otherContext.newPage();
  await signInNew(other);
  await other.goto(WEBHOOKS);
  await expect(other.getByText(HOOK)).toHaveCount(0);
  await otherContext.close();

  // Keyboard: the first action is reachable and shows focus.
  await card.getByRole("button", { name: "Turn off" }).focus();
  await expect(card.getByRole("button", { name: "Turn off" })).toBeFocused();
  await card.getByRole("button", { name: "Turn off" }).click();
  await expect(card.getByText("Off", { exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "Turn on" })).toBeVisible();
  const [off] = await query<{ active: boolean }>(
    "select active from webhook_endpoint where id = $1",
    [endpointId],
  );
  expect(off?.active).toBe(false);

  // Delete is in the ⋯ menu, behind a dialog.
  const more = card.getByRole("button", { name: "More actions for this webhook" });
  await more.click();
  await page.getByRole("menuitem", { name: "Delete…" }).click();
  await page.getByRole("button", { name: "Delete webhook" }).click();
  await expect(page.getByText(HOOK)).toHaveCount(0);
  const left = await query<{ n: number }>(
    `select (select count(*) from webhook_endpoint where workspace_id = $1)::int
       + (select count(*) from webhook_delivery where workspace_id = $1)::int as n`,
    [ws],
  );
  expect(left[0]?.n).toBe(0);
});

test("on Free a new response writes one webhook job", async ({ page, context }) => {
  const email = await signInNew(page);
  const ws = await workspaceOf(email);
  await addEndpoint(ws);
  const { host, formUrl } = await newForm(page, "Hooked");
  await addQuestion(page, "Short text", "Your name");
  await publish(page);

  const visitor = await visit(context, `${host}/hooked`);
  await visitor.getByLabel("Your name").fill("Ann");
  await humanChecked(visitor);
  await visitor.getByRole("button", { name: "Submit" }).click();
  await expect(visitor.getByRole("heading", { name: "Thank you" })).toBeVisible();
  await visitor.close();

  const stored = await query<{ n: number }>(
    "select count(*)::int as n from submission where form_id = $1",
    [formIdOf(formUrl)],
  );
  expect(stored[0]?.n).toBe(1);
  const jobs = await query<{ n: number }>(
    "select count(*)::int as n from outbox where workspace_id = $1 and topic = 'webhook.fanout'",
    [ws],
  );
  expect(jobs[0]?.n).toBe(1);
});

test("a webhook sends all forms or only those chosen, from either page", async ({ page }) => {
  const email = await signInNew(page);
  const ws = await workspaceOf(email);
  const endpointId = await addEndpoint(ws);
  const alpha = await newForm(page, "Alpha");
  // Beta goes in Alpha's project (the last one opened).
  await page.goto(`${app}/dashboard/forms`);
  await (await openNewForm(page)).getByLabel("Name", { exact: true }).fill("Beta");
  await page.getByRole("button", { name: "Create form" }).click();
  await expect(page).toHaveURL(/\/dashboard\/forms\/[0-9a-f-]{36}$/);
  const chosen = () =>
    query<{ all_forms: boolean; forms: string[] }>(
      `select e.all_forms, coalesce(array_agg(f.name order by f.name)
         filter (where f.name is not null), '{}') as forms
       from webhook_endpoint e
       left join webhook_endpoint_form ef on ef.endpoint_id = e.id
       left join form f on f.id = ef.form_id
       where e.id = $1 group by e.all_forms`,
      [endpointId],
    ).then((rows) => rows[0]);

  // The Webhooks page: from all forms to Alpha only.
  await page.goto(WEBHOOKS);
  const card = page.getByRole("region", { name: `Webhook ${HOOK}` });
  await expect(card.getByTestId("webhook-events")).toHaveText("Form responses (all forms)");
  await card.getByRole("button", { name: "Choose events" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("switch", { name: /All forms/ }).click();
  await expect(dialog.getByText("With none chosen, no form responses are sent.")).toBeVisible();
  await dialog.getByRole("checkbox", { name: "Alpha" }).click();
  await page.setViewportSize(PHONE);
  await page.screenshot({ path: "test-results/webhook-forms-390.png" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card.getByTestId("webhook-events")).toHaveText("Form responses (Alpha)");
  expect(await chosen()).toEqual({ all_forms: false, forms: ["Alpha"] });

  // Alpha's own settings: the webhook is on for it; turning it off leaves none.
  await page.goto(`${alpha.formUrl}?tab=settings`);
  await page
    .getByRole("navigation", { name: "Settings" })
    .getByRole("button", {
      name: "Webhooks",
    })
    .click();
  const hook = page.getByRole("switch", { name: HOOK });
  await expect(hook).toBeChecked();
  await expect(page.getByRole("link", { name: "Manage webhooks" })).toHaveAttribute(
    "href",
    "/dashboard/settings/webhooks",
  );
  await page.screenshot({ path: "test-results/form-webhooks-1440.png" });
  await hook.click();
  await expect(hook).not.toBeChecked();
  await expect.poll(chosen).toEqual({ all_forms: false, forms: [] });
  await page.goto(WEBHOOKS);
  await expect(card.getByTestId("webhook-events")).toHaveText("Form responses (no forms chosen)");

  // Two more: one off for the workspace, so its line stays dashed, one with no forms chosen.
  await query(
    `insert into webhook_endpoint (id, workspace_id, url, secret, active, all_forms)
     values (gen_random_uuid(), $1, 'https://old.example.com/in', $2::jsonb, false, true),
            (gen_random_uuid(), $1, 'https://hooks.example.com/crm', $2::jsonb, true, false)`,
    [ws, SEALED],
  );

  // Back to all forms; then leaving Alpha out from its settings keeps Beta.
  await card.getByRole("button", { name: "Choose events" }).click();
  await dialog.getByRole("switch", { name: /All forms/ }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(card.getByTestId("webhook-events")).toHaveText("Form responses (all forms)");
  await page.goto(`${alpha.formUrl}?tab=settings`);
  await page
    .getByRole("navigation", { name: "Settings" })
    .getByRole("button", {
      name: "Webhooks",
    })
    .click();
  const row = page.getByRole("listitem").filter({ hasText: "/papertwig" });
  await expect(row.getByText("All forms", { exact: true })).toBeVisible();
  const old = page.getByRole("switch", { name: "https://old.example.com/in" });
  await expect(old).toBeChecked();
  await expect(old).toHaveAccessibleDescription(/^Not sending/);
  await expect(
    page.getByRole("switch", { name: "https://hooks.example.com/crm" }),
  ).not.toBeChecked();
  await page.screenshot({ path: "test-results/form-webhooks-wired-1440.png" });
  await page.setViewportSize(PHONE);
  await page.screenshot({ path: "test-results/form-webhooks-390.png" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("switch", { name: HOOK }).click();
  await expect.poll(chosen).toEqual({ all_forms: false, forms: ["Beta"] });
});

test("signed out, the page asks to sign in", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(WEBHOOKS);
  await expect(page).toHaveURL(/\/sign-in/);
  await context.close();
});
