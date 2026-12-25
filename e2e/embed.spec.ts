import { randomBytes } from "node:crypto";
import { type BrowserContext, expect, type FrameLocator, type Page, test } from "@playwright/test";
import {
  addQuestion,
  formIdOf,
  newForm,
  openTab,
  publish,
  query,
  saved,
  signIn,
} from "./form-helpers";
import { app, uniqueIp } from "./sign-in-helpers";

// Phase 5 slice 1: the embed loader on a customer's site. The customer's page is served by
// Playwright on its own origin; the loader and the form come from the local pages build.
// Chrome asks before a site reaches the local network (Local Network Access), and the local
// build is on it; real customers reach papertwig.link, which is public. So the customer's
// page is on a loopback name and the test grants that permission.

const CUSTOMER = "http://customer.localhost:4399";

test.use({ permissions: ["local-network-access"] });

type Customer = { page: Page; errors: string[] };

/**
 * The customer's page: their own heading, then `html`, then a script of their own that must
 * always run. `before` adds routes (a blocked or broken loader) before the page loads.
 */
async function customerPage(
  context: BrowserContext,
  formHost: string,
  html: string,
  before?: (page: Page) => Promise<void>,
): Promise<Customer> {
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // Rate limits are per address: one of its own for this visitor's requests to the form.
  const ip = uniqueIp();
  await page.route(`${formHost}/**`, (route) =>
    route.continue({ headers: { ...route.request().headers(), "cf-connecting-ip": ip } }),
  );
  await page.route(`${CUSTOMER}/**`, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html lang="en"><head><title>Customer</title></head><body><h1>Our product</h1>${html}<script>document.body.dataset.hostOk = "1";</script></body></html>`,
    }),
  );
  if (before) await before(page);
  await page.goto(`${CUSTOMER}/`);
  await expect(page.locator("body[data-host-ok='1']")).toBeAttached();
  return { page, errors };
}

/** The frame's height matches its form's (within a pixel) and is not the starting 480. */
async function expectFitted(page: Page, frame: FrameLocator, title: string): Promise<void> {
  const iframe = page.locator(`iframe[title="${title}"]`);
  await expect
    .poll(async () => {
      const outer = await iframe.evaluate((f) => f.getBoundingClientRect().height);
      const inner = await frame.locator("body").evaluate((b) => b.getBoundingClientRect().height);
      return outer !== 480 && Math.abs(outer - Math.ceil(inner)) <= 1;
    })
    .toBe(true);
}

/** A published one-question form and both of its snippets, read from the Share tab. */
async function publishedForm(page: Page) {
  await signIn(page);
  const { host, formUrl } = await newForm(page, "Contact");
  await addQuestion(page, "Short text", "Your name");
  await publish(page);
  await openTab(page, "Share");
  await page.getByRole("button", { name: "Embed", exact: true }).click();
  const embed = page.getByRole("region", { name: "Embed" });
  const [inline, popup] = await embed.locator("pre").allInnerTexts();
  expect(inline).toBe(
    `<div data-papertwig-form="contact"></div>\n<script src="${host}/w.js" async></script>`,
  );
  expect(popup).toContain('<button type="button" data-papertwig-popup="contact">Contact</button>');
  // The customer docs explain the snippets (apps/docs), in a new tab.
  const docs = embed.getByRole("link", { name: /How embedding works/ });
  await expect(docs).toHaveAttribute("href", "https://docs.papertwig.com/forms/embed/");
  await expect(docs).toHaveAttribute("target", "_blank");
  return { host, formId: formIdOf(formUrl), inline: inline ?? "", popup: popup ?? "" };
}

test("an inline embed fits its form, ignores forged messages and submits", async ({
  page,
  context,
}) => {
  test.slow();
  const { host, formId, inline } = await publishedForm(page);

  const framing = await page.request.get(`${host}/embed/contact`);
  expect(framing.headers()["content-security-policy"]).toContain("frame-ancestors *;");
  expect(framing.headers()["x-frame-options"]).toBeUndefined();

  const { page: site, errors } = await customerPage(context, host, inline);
  const form = site.frameLocator('iframe[title="Form"]');
  await expect(form.locator("form[data-ready]")).toBeVisible();
  await expect(form.getByLabel("Your name")).toBeVisible();
  // The badge (slice 2) is inside the frame and counted in its height.
  await expect(form.getByRole("link", { name: /^Made with papertwig/ })).toBeVisible();
  await expectFitted(site, form, "Form");

  // The customer's page (or anything on it) cannot resize the frame. Turnstile may still be
  // changing the form's real height, so the check is that the forged one never lands.
  const iframe = site.locator('iframe[title="Form"]');
  await site.evaluate(() => {
    window.postMessage({ papertwig: 1, type: "height", height: 5 }, "*");
    window.dispatchEvent(
      new MessageEvent("message", {
        data: { papertwig: 1, type: "height", height: 5 },
        origin: new URL(document.querySelector("iframe")?.src ?? "").origin,
      }),
    );
  });
  await site.waitForTimeout(300);
  expect(await iframe.evaluate((f) => f.style.height)).not.toBe("5px");
  await expectFitted(site, form, "Form");

  await form.getByLabel("Your name").fill("Ada");
  await expect(form.locator("input[name=cf-turnstile-response]")).toHaveValue(/.+/, {
    timeout: 15_000,
  });
  await form.getByRole("button", { name: "Submit" }).click();
  await expect(form.getByRole("heading", { name: "Thank you" })).toBeVisible();
  await expectFitted(site, form, "Form");
  const rows = await query<{ answers: Record<string, unknown> }>(
    "select answers from submission where form_id = $1",
    [formId],
  );
  expect(rows).toHaveLength(1);
  expect(rows[0]?.answers).toMatchObject({ q1: "Ada" });
  expect(errors).toEqual([]);

  // A form with a password opens in a new tab: its unlock cookie would not reach a frame.
  const salt = randomBytes(16).toString("base64url");
  await query("update form set password_hash = $1 where id = $2", [
    `pbkdf2$100000$${salt}$${randomBytes(32).toString("base64url")}`,
    formId,
  ]);
  await site.reload();
  await expect(form.getByText("This form needs a password.")).toBeVisible();
  const open = form.getByRole("link", { name: "Open this form (opens in a new tab)" });
  await expect(open).toHaveAttribute("href", "/contact");
  await expect(open).toHaveAttribute("target", "_blank");
  await expect(form.getByLabel("Password")).toHaveCount(0);
});

// Phase 7's exit gate: the loader now also carries the feedback launcher (slice 9). A page
// with both gets both, and the launcher changes nothing about the form's frame. Phase 8's
// exit gate adds a testimonial wall (slice 7) to the same page: all three work.
test("a form, a wall and the feedback launcher on one page, from one loader, each work", async ({
  page,
  context,
}) => {
  test.slow();
  const { host, formId, inline } = await publishedForm(page);
  const slug = new URL(host).hostname.split(".")[0];
  await page.goto(`${app}/dashboard/projects/${slug}/feedback`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Open feedback board" }).click();
  await expect(page.getByText("Nothing waiting.")).toBeVisible();
  await query(
    `insert into testimonial (id, workspace_id, project_id, rating, text, author_name, status,
       source, consent_at, consent_by)
     select $1, workspace_id, id, 5, 'Ada says it is lovely.', 'Ada', 'approved', 'manual',
       now(), 'e2e' from project where slug = $2`,
    [crypto.randomUUID(), slug],
  );
  await page.goto(`${app}/dashboard/projects/${slug}/testimonials/walls/new`, {
    waitUntil: "networkidle",
  });
  await page.getByLabel("Name", { exact: true }).fill("Home page");
  await page.getByRole("button", { name: "Create wall" }).click();
  await expect(page.getByText("Saved. The wall updates within a minute.")).toBeVisible();

  const views: unknown[] = [];
  const { page: site, errors } = await customerPage(
    context,
    host,
    `${inline}\n<div data-papertwig-wall="home-page"></div>\n<div data-papertwig-feedback></div>`,
    async (p) => {
      p.on("request", (r) => {
        const body = r.url() === `${host}/api/events` ? r.postDataJSON() : null;
        if (body?.wall) views.push(body);
      });
    },
  );
  await expect(site.locator(`script[src="${host}/w.js"]`)).toHaveCount(1);
  const form = site.frameLocator('iframe[title="Form"]');
  await expect(form.getByLabel("Your name")).toBeVisible();
  await expectFitted(site, form, "Form");
  const wall = site.frameLocator('iframe[title="Testimonials"]');
  await expect(wall.getByTestId("wall-card")).toContainText("Ada says it is lovely.");
  await expectFitted(site, wall, "Testimonials");
  // The embedded wall counts its view as the hosted one does (exit gate).
  await expect.poll(() => views).toEqual([{ wall: "home-page", kind: "view" }]);

  // The launcher opens and closes; the form's frame still fits its own form (Turnstile may
  // still change the form's real height, so no fixed number).
  const button = site.getByRole("button", { name: "What's new" });
  await expect(button).toBeVisible();
  await button.click();
  const drawer = site.getByRole("dialog", { name: "What's new" });
  await expect(drawer).toBeVisible();
  const frame = site.frameLocator('iframe[title="What\'s new"]');
  await expect(frame.getByRole("heading", { name: "What's new", level: 1 })).toBeVisible();
  await expectFitted(site, form, "Form");
  await expectFitted(site, wall, "Testimonials");
  await site.keyboard.press("Escape");
  await expect(drawer).toBeHidden();

  // The form still submits as before.
  await form.getByLabel("Your name").fill("Ada");
  await expect(form.locator("input[name=cf-turnstile-response]")).toHaveValue(/.+/, {
    timeout: 15_000,
  });
  await form.getByRole("button", { name: "Submit" }).click();
  await expect(form.getByRole("heading", { name: "Thank you" })).toBeVisible();
  await expectFitted(site, form, "Form");
  const rows = await query("select id from submission where form_id = $1", [formId]);
  expect(rows).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("a popup opens from a button added later, closes on Escape and the backdrop", async ({
  page,
  context,
}) => {
  test.slow();
  const { host, popup } = await publishedForm(page);
  const script = popup.split("\n")[1] ?? "";
  // A single-page app: the button arrives after the loader has run.
  const late = `${script}<script>setTimeout(() => { const b = document.createElement("button"); b.type = "button"; b.dataset.papertwigPopup = "contact"; b.textContent = "Contact"; document.body.append(b); }, 800);</script>`;
  const { page: site, errors } = await customerPage(context, host, late);

  const trigger = site.getByRole("button", { name: "Contact" });
  await trigger.click();
  const dialog = site.getByRole("dialog", { name: "Form" });
  await expect(dialog).toBeVisible();
  const form = site.frameLocator('iframe[title="Form"]');
  await expect(form.locator("form[data-ready]")).toBeVisible();
  await expectFitted(site, form, "Form");

  // Escape inside the form asks the loader to close; focus goes back to the button.
  await form.getByLabel("Your name").fill("Grace");
  await form.getByLabel("Your name").press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  // Opening again keeps what was typed (same frame); the backdrop closes it.
  await trigger.click();
  await expect(dialog).toBeVisible();
  await expect(form.getByLabel("Your name")).toHaveValue("Grace");
  await site.mouse.click(5, 5);
  await expect(dialog).toBeHidden();
  // The close button, by keyboard.
  await trigger.click();
  await dialog.getByRole("button", { name: "Close" }).press("Enter");
  await expect(dialog).toBeHidden();
  expect(await site.locator("papertwig-popup").count()).toBe(1);
  expect(errors).toEqual([]);
});

test("a blocked, failing or broken loader leaves the customer's page working", async ({
  context,
}) => {
  // Any pages host serves the loader; no form is needed to load it.
  const host = "http://localhost:4302";
  const html = `<div data-papertwig-form="contact"></div><script src="${host}/w.js" async></script>`;

  const blocked = await customerPage(context, host, html, (p) =>
    p.route(`${host}/w.js`, (route) => route.abort("blockedbyclient")),
  );
  const failing = await customerPage(context, host, html, (p) =>
    p.route(`${host}/w/*`, (route) => route.fulfill({ status: 500, body: "oops" })),
  );
  for (const { page, errors } of [blocked, failing]) {
    await page.waitForTimeout(500);
    await expect(page.locator("iframe")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Our product" })).toBeVisible();
    expect(errors).toEqual([]);
  }

  // A bundle that throws reports its own error, but the page's own script still ran
  // (customerPage checks it) and the page still works.
  const broken = await customerPage(context, host, html, (p) =>
    p.route(`${host}/w/*`, (route) =>
      route.fulfill({ contentType: "text/javascript", body: "throw new Error('broken');" }),
    ),
  );
  await expect(broken.page.getByRole("heading", { name: "Our product" })).toBeVisible();

  // The real loader, twice on one page, with a form that does not exist: one frame, which
  // no site may show (an unknown form has no allowed sites).
  const twice = await customerPage(
    context,
    host,
    `${html}<script src="${host}/w.js" async></script>`,
  );
  await expect(twice.page.locator("iframe")).toHaveCount(1);
  const unknown = await twice.page.request.get(`${host}/embed/contact`);
  expect(unknown.status()).toBe(404);
  expect(unknown.headers()["content-security-policy"]).toContain("frame-ancestors 'none';");
  expect(twice.errors).toEqual([]);
});

/** True once the browser has refused to show the frame (Chrome puts an error page there). */
async function refused(page: Page): Promise<boolean> {
  return page.frames().some((f) => f.url().startsWith("chrome-error://"));
}

test("allowed sites: only the listed sites can show the form", async ({ page, context }) => {
  test.slow();
  const { host, inline } = await publishedForm(page);
  const field = async () => {
    await openTab(page, "Settings");
    await page
      .getByRole("navigation", { name: "Settings" })
      .getByRole("button", { name: "Access" })
      .click();
    await page.getByRole("radio", { name: "Only these websites" }).click();
    return page.getByRole("textbox", { name: "Websites, one per line" });
  };

  // Something that is not a site is flagged and not saved.
  const sites = await field();
  await sites.fill("example.com/form");
  await expect(page.getByText("“example.com/form”: Enter a site like example.com")).toBeVisible();

  // Another site only: the customer's page cannot show the form; its own link still works.
  await sites.fill("example.com\n*.example.org");
  await saved(page);
  await publish(page);
  const policy = async () =>
    (await page.request.get(`${host}/embed/contact`)).headers()["content-security-policy"];
  expect(await policy()).toContain("frame-ancestors https://example.com https://*.example.org;");
  const blocked = await customerPage(context, host, inline);
  await expect.poll(() => refused(blocked.page)).toBe(true);
  await expect(blocked.page.frameLocator("iframe").locator("form")).toHaveCount(0);
  await expect(blocked.page.getByRole("heading", { name: "Our product" })).toBeVisible();
  const hosted = await page.request.get(`${host}/contact`);
  expect(hosted.status()).toBe(200);
  await openTab(page, "Share");
  await page.getByRole("button", { name: "Embed", exact: true }).click();
  await page.getByRole("button", { name: "About embedding" }).hover();
  await expect(page.getByText("Only on example.com, *.example.org.")).toBeVisible();

  // Add the customer's site (local testing may use http): now it shows there.
  await (await field()).fill("example.com\ncustomer.localhost:4399");
  await saved(page);
  await publish(page);
  expect(await policy()).toContain(
    "frame-ancestors https://example.com http://customer.localhost:4399;",
  );
  const allowed = await customerPage(context, host, inline);
  const form = allowed.page.frameLocator('iframe[title="Form"]');
  await expect(form.locator("form[data-ready]")).toBeVisible();
  await expect(form.getByLabel("Your name")).toBeVisible();
  expect(await refused(allowed.page)).toBe(false);

  // Any website again.
  await field();
  await page.getByRole("radio", { name: "Any website" }).click();
  await saved(page);
  await publish(page);
  expect(await policy()).toContain("frame-ancestors *;");
});
