import { expect, test } from "@playwright/test";
import {
  openNewProject,
  PHONE,
  projectAddress,
  projectName,
  query,
  signIn,
  subscribe,
} from "./form-helpers";
import { app } from "./sign-in-helpers";

// Phase 7 slice 8: the board's weekly email. On Free the switch is off with Upgrade; on a
// paid plan it switches on and says when the next one goes and to how many people follow
// the ideas. No jobs Worker runs here, so the Monday run and the sending are covered by the
// database and unit tests (feedback-digest.db.test.ts, apps/jobs feedback-digest.test.ts).

// 08:00 UTC, when it goes, is 13:30 there: times show in the reader's zone.
test.use({ timezoneId: "Asia/Kolkata" });

test("the weekly email: paid plans switch it on, and see when it goes", async ({ page }) => {
  test.slow();
  await signIn(page);
  const slug = `e2e-${crypto.randomUUID().slice(0, 8)}`;
  await page.goto(`${app}/dashboard/projects`);
  await openNewProject(page);
  await projectName(page).fill("Acme");
  await projectAddress(page).fill(slug);
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(`${app}/dashboard/projects/${slug}`);
  const feedback = `${app}/dashboard/projects/${slug}/feedback`;
  await page.goto(feedback, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Open feedback board" }).click();
  await expect(page.getByText("Nothing waiting.")).toBeVisible();

  // One confirmed voter follows an idea on the board.
  const [b] = await query<{ ws: string; board: string; project: string }>(
    `select b.workspace_id as ws, b.id as board, p.id as project
     from board b join project p on p.id = b.project_id where p.slug = $1`,
    [slug],
  );
  if (!b) throw new Error("no board");
  const ideaId = crypto.randomUUID();
  const voterId = crypto.randomUUID();
  await query(
    `insert into idea (id, workspace_id, board_id, title, status) values ($1, $2, $3, 'Export', 'open')`,
    [ideaId, b.ws, b.board],
  );
  await query(
    `insert into voter (id, workspace_id, project_id, email_normalised, email_canonical, confirmed_at)
     values ($1, $2, $3, $4, $4, now())`,
    [voterId, b.ws, b.project, `voter-${voterId}@example.test`],
  );
  await query(
    `insert into vote (workspace_id, idea_id, voter_id, confirmed_at) values ($1, $2, $3, now())`,
    [b.ws, ideaId, voterId],
  );

  // Free: off, with Upgrade.
  await page.goto(`${feedback}?tab=settings`, { waitUntil: "networkidle" });
  const section = page.getByRole("region", { name: "Weekly email" });
  const toggle = section.getByRole("switch", { name: "Weekly email to voters" });
  await expect(toggle).toBeDisabled();
  await expect(section.getByTestId("digest-note")).toContainText("Paid plans send this email.");
  await expect(section.getByRole("link", { name: "Upgrade" })).toBeVisible();
  await expect(section.getByRole("button", { name: "Save" })).toHaveCount(0);

  // Paid: switched on, it says when the next goes and who follows.
  await subscribe(page, "starter");
  await page.reload({ waitUntil: "networkidle" });
  await expect(section.getByTestId("digest-note")).toContainText("1 person follows your ideas.");
  await toggle.click();
  await section.getByRole("button", { name: "Save" }).click();
  await expect(section.getByRole("status")).toHaveText("Saved.");
  await page.reload({ waitUntil: "networkidle" });
  await expect(toggle).toBeChecked();
  await expect(section.getByTestId("digest-note")).toContainText(
    /Next: Monday,? \d{1,2} \w{3}, 13:30, if anything happened that week\. 1 person follows/,
  );
  const [row] = await query<{ on: boolean }>("select digests_on as on from board where id = $1", [
    b.board,
  ]);
  expect(row?.on).toBe(true);

  // After a week, it says how many it reached.
  await query(
    `update board set digest_week = '2026-12-28', digest_sent = 120
     where id = $1`,
    [b.board],
  );
  await page.setViewportSize(PHONE);
  await page.reload({ waitUntil: "networkidle" });
  await expect(section.getByTestId("digest-note")).toContainText("Last sent 28 Dec to 120 people.");
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(PHONE.width);

  // Switched off again.
  await toggle.click();
  await section.getByRole("button", { name: "Save" }).click();
  await expect(section.getByRole("status")).toHaveText("Saved.");
  const [after] = await query<{ on: boolean }>("select digests_on as on from board where id = $1", [
    b.board,
  ]);
  expect(after?.on).toBe(false);
});
