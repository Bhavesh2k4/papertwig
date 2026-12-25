import { type Browser, expect, type Page, test } from "@playwright/test";
import {
  FORMS,
  formIdOf,
  newForm,
  openNewForm,
  openNewProject,
  PHONE,
  projectAddress,
  projectName,
  query,
  signIn,
  userIdOf,
} from "./form-helpers";
import { app } from "./sign-in-helpers";

// Phase 6b slice 3a: the member role and Settings › People. Invites arrive in slice 3b, so
// a member is added here with SQL. The server's own refusals are guarded by
// apps/app/app/dashboard/owner-only.test.ts (every action named, owner-only ones checked);
// these check what a member sees, the export routes, removing and leaving.

const menuButton = (page: Page) => page.getByTestId("sidebar-workspace");

// Priya's workspace with a project, and Sam in it as a member with it open.
async function team(page: Page, browser: Browser) {
  await signIn(page);
  const slug = `e2e-${crypto.randomUUID().slice(0, 8)}`;
  await openNewProject(page);
  await projectName(page).fill("Acme");
  await projectAddress(page).fill(slug);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/projects/${slug}`);
  const [ws] = await query<{ id: string }>(
    "select organization_id as id from member where user_id = $1 and role = 'owner'",
    [await userIdOf(page)],
  );
  if (!ws) throw new Error("no workspace");
  await query("update organization set name = 'Priya Co' where id = $1", [ws.id]);

  const sam = await (await browser.newContext()).newPage();
  await signIn(sam);
  const samId = await userIdOf(sam);
  await query(
    `insert into member (id, organization_id, user_id, role, created_at)
     values ($1, $2, $3, 'member', now())`,
    [crypto.randomUUID(), ws.id, samId],
  );
  await query("update session set active_organization_id = $1 where user_id = $2", [ws.id, samId]);
  await sam.reload();
  await expect(menuButton(sam)).toContainText("Priya Co");
  return { sam, slug };
}

test("a member works in the workspace but never reaches the owner's things", async ({
  page,
  browser,
}) => {
  const { sam, slug } = await team(page, browser);

  await menuButton(sam).click();
  const menu = sam.getByRole("menu");
  await expect(menu).toContainText("Free plan · 2 people");
  await expect(menu.getByRole("menuitem", { name: "Invite people" })).toHaveCount(0);
  await expect(menu.getByRole("menuitem", { name: "Plan and usage" })).toHaveCount(0);
  await sam.keyboard.press("Escape");

  // Settings: General and People only; the owner's pages send a member back.
  await sam.goto(`${app}/dashboard/settings`);
  const tabs = sam.getByRole("navigation", { name: "Settings sections" }).getByRole("link");
  await expect(tabs).toHaveText(["General", "People"]);
  await expect(sam.getByRole("button", { name: "Delete workspace" })).toHaveCount(0);
  for (const path of ["plan", "webhooks"]) {
    await sam.goto(`${app}/dashboard/settings/${path}`);
    await expect(sam).toHaveURL(`${app}/dashboard/settings`);
  }

  // Projects: rename, but no delete; its settings have no custom domain or danger zone.
  await sam.goto(`${app}/dashboard/projects`);
  await sam.getByRole("button", { name: "More actions for Acme" }).click();
  await expect(sam.getByRole("menuitem", { name: "Rename" })).toBeVisible();
  await expect(sam.getByRole("menuitem", { name: /Delete/ })).toHaveCount(0);
  await sam.keyboard.press("Escape");
  await sam.goto(`${app}/dashboard/projects/${slug}/settings`);
  await expect(sam.getByRole("heading", { name: "Project", exact: true })).toBeVisible();
  await expect(sam.getByText("Danger zone")).toHaveCount(0);
  await expect(sam.getByText("Custom domain")).toHaveCount(0);

  // He can edit forms, but not the plan: no Upgrade beside what Free lacks.
  await sam.goto(FORMS);
  const row = await openNewForm(sam);
  await row.getByLabel("Name", { exact: true }).fill("Survey");
  await sam.getByRole("button", { name: "Create form" }).click();
  await expect(sam).toHaveURL(new RegExp(`^${FORMS}/[0-9a-f-]{36}$`));
  await sam.goto(`${sam.url()}?tab=settings`);
  const badge = sam.getByRole("switch", { name: "“Made with papertwig”" });
  await expect(badge).toBeDisabled();
  await expect(sam.getByText("Paid plans", { exact: true })).toBeVisible();
  await expect(sam.getByRole("link", { name: /Upgrade/ })).toHaveCount(0);

  // Exports are refused by the server, not only hidden.
  const form = crypto.randomUUID();
  for (const path of [
    "/dashboard/settings/export",
    `/dashboard/forms/${form}/responses/export`,
    `/dashboard/forms/${form}/waitlist/export`,
  ]) {
    expect((await sam.request.get(`${app}${path}`, { maxRedirects: 0 })).status()).toBe(403);
  }
});

test("the owner removes a member", async ({ page, browser }) => {
  const { sam } = await team(page, browser);
  await page.goto(`${app}/dashboard/settings/people`);
  await expect(page.getByRole("heading", { name: "2 people" })).toBeVisible();
  await page.getByRole("button", { name: /^Remove/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading")).toHaveText(/^Remove .+\?$/);
  await dialog.getByRole("button", { name: "Remove" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { name: "1 person" })).toBeVisible();

  // Sam is back in a workspace of his own.
  await sam.goto(`${app}/dashboard/projects`);
  await expect(sam.getByRole("heading", { name: "Create your first project" })).toBeVisible();
  await expect(menuButton(sam)).toContainText("My workspace");
});

test("390px: a member leaves", async ({ page, browser }) => {
  const { sam } = await team(page, browser);
  await sam.setViewportSize(PHONE);
  await sam.goto(`${app}/dashboard/settings/people`);
  await expect(sam.getByText("(you)")).toBeVisible();
  await expect(sam.getByRole("button", { name: /^Remove/ })).toHaveCount(0);
  await sam.getByRole("button", { name: "Leave workspace" }).click();
  await sam.getByRole("dialog").getByRole("button", { name: "Leave workspace" }).click();
  await expect(sam).toHaveURL(`${app}/dashboard/projects`);
  await expect(sam.getByRole("heading", { name: "Create your first project" })).toBeVisible();

  await page.goto(`${app}/dashboard/settings/people`);
  await expect(page.getByRole("heading", { name: "1 person" })).toBeVisible();
});

// Phase 6b exit gate: a member reaches only the workspace he belongs to. Links to another
// owner's project and form, and to Priya's once he is removed, are "not found" (the
// workspace comes from his login, never from the link), and show none of their content.
test("a member's links reach only his own workspace, and nothing once removed", async ({
  page,
  browser,
}) => {
  test.slow(); // three people, two projects and twelve page loads
  const { sam, slug } = await team(page, browser);
  await page.goto(FORMS);
  await (await openNewForm(page)).getByLabel("Name", { exact: true }).fill("Priya signup");
  await page.getByRole("button", { name: "Create form" }).click();
  await expect(page).toHaveURL(new RegExp(`^${FORMS}/[0-9a-f-]{36}$`));
  const priyaForm = page.url();

  const ola = await (await browser.newContext()).newPage();
  await signIn(ola);
  const { formUrl: olaForm } = await newForm(ola, "Ola waitlist");
  const [olaProject] = await query<{ slug: string }>(
    "select p.slug from form f join project p on p.id = f.project_id where f.id = $1",
    [formIdOf(olaForm)],
  );
  if (!olaProject) throw new Error("no project");

  const unreachable = async (urls: string[], hidden: string) => {
    for (const url of urls) {
      const status = (await sam.goto(url))?.status();
      // Analytics is a soft 404: its loading boundary has started streaming (waitlist-owner.spec).
      expect(status, url).toBe(url.endsWith("/analytics") ? 200 : 404);
      await expect(sam.getByRole("heading", { name: "Page not found" })).toBeVisible();
      await expect(sam.getByText(hidden)).toHaveCount(0);
    }
    const open = await sam.request.get(`${urls[2]}/open`, { maxRedirects: 0 });
    expect(open.status()).toBe(404);
  };
  const pages = (project: string, form: string) => [
    `${app}/dashboard/projects/${project}`,
    `${app}/dashboard/projects/${project}/settings`,
    form,
    `${form}/responses`,
    `${form}/analytics`,
  ];

  // Sam, in Priya Co, reaches her form but not Ola's.
  expect((await sam.goto(priyaForm))?.status()).toBe(200);
  await expect(sam.getByText("Priya signup").first()).toBeVisible();
  await unreachable(pages(olaProject.slug, olaForm), "Ola waitlist");

  // Removed: Priya's links are closed to him at once.
  await query(
    "delete from member where organization_id in (select organization_id from member where user_id = $1 and role = 'owner') and role = 'member'",
    [await userIdOf(page)],
  );
  await unreachable(pages(slug, priyaForm), "Priya signup");
  await sam.goto(`${app}/dashboard/projects`);
  await expect(menuButton(sam)).toContainText("My workspace");
});

// Phase 8 exit gate: the same for testimonials and walls. Sam reaches Priya's queue, walls
// and a wall's open link; another owner's are "not found", photo and open link included.
test("a member reaches his workspace's testimonials and walls, never another's", async ({
  page,
  browser,
}) => {
  test.slow(); // three people, two walls and a dozen page loads
  const { sam, slug } = await team(page, browser);

  // A wall and a waiting testimonial with a photo, in Priya's project and in Ola's.
  const setUp = async (owner: Page, project: string, name: string) => {
    const [p] = await query<{ id: string; ws: string }>(
      "select id, workspace_id as ws from project where slug = $1",
      [project],
    );
    const testimonialId = crypto.randomUUID();
    await query(
      `insert into testimonial (id, workspace_id, project_id, rating, text, author_name, status,
         source, consent_at, consent_by, avatar_type, avatar_size)
       values ($1, $2, $3, 5, $4, $5, 'pending', 'manual', now(), 'e2e', 'image/png', 10)`,
      [testimonialId, p?.ws, p?.id, `${name} says it is lovely.`, name],
    );
    await owner.goto(`${app}/dashboard/projects/${project}/testimonials/walls/new`, {
      waitUntil: "networkidle",
    });
    await owner.getByLabel("Name", { exact: true }).fill(`${name} wall`);
    await owner.getByRole("button", { name: "Create wall" }).click();
    await expect(owner.getByText("Saved. The wall updates within a minute.")).toBeVisible();
    const wall = owner.url().split("?")[0] ?? "";
    return { testimonialId, wall, projectId: p?.id ?? "" };
  };
  const priya = await setUp(page, slug, "Priya");

  const ola = await (await browser.newContext()).newPage();
  await signIn(ola);
  const olaSlug = `e2e-${crypto.randomUUID().slice(0, 8)}`;
  await openNewProject(ola);
  await projectName(ola).fill("Ola Co site");
  await projectAddress(ola).fill(olaSlug);
  await ola.getByRole("button", { name: "Create project" }).click();
  await expect(ola).toHaveURL(`${app}/dashboard/projects/${olaSlug}`);
  const olas = await setUp(ola, olaSlug, "Ola");

  // Priya's: the queue, the walls, the wall and its signed open link, the photo's link.
  const base = (project: string) => `${app}/dashboard/projects/${project}/testimonials`;
  expect((await sam.goto(base(slug)))?.status()).toBe(200);
  await expect(sam.getByText("Priya says it is lovely.")).toBeVisible();
  expect((await sam.goto(`${base(slug)}/walls`))?.status()).toBe(200);
  await expect(sam.getByRole("link", { name: "Priya wall", exact: true })).toBeVisible();
  expect((await sam.goto(priya.wall))?.status()).toBe(200);
  for (const path of [`${priya.wall}/open`, `${app}/dashboard/avatars/${priya.testimonialId}`]) {
    const res = await sam.request.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBe(303);
    expect(res.headers().location, path).toContain(`${slug}.localhost:4302/`);
  }

  // Ola's: every page and link is "not found", and shows none of it.
  for (const url of [base(olaSlug), `${base(olaSlug)}/walls`, olas.wall]) {
    expect((await sam.goto(url))?.status(), url).toBe(404);
    await expect(sam.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await expect(sam.getByText(/Ola (says|wall)/)).toHaveCount(0);
  }
  for (const path of [
    `${olas.wall}/open`,
    `${app}/dashboard/avatars/${olas.testimonialId}`,
    // Priya's project's address with Ola's wall: the wall must be the project's too.
    `${base(slug)}/walls/${olas.wall.split("/").at(-1)}/open`,
  ]) {
    const res = await sam.request.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBe(404);
  }
});
