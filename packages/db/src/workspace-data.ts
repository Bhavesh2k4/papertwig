import type { WorkspaceRecords } from "@papertwig/core";
import { and, asc, eq, sql } from "drizzle-orm";
import { queueDomainCleanup } from "./custom-domain.ts";
import { lockForms, queueFormCleanup } from "./form.ts";
import type { Db } from "./outbox.ts";
import { boardSlugs, queueAccountBoards, queueBoardDelete } from "./public-board.ts";
import { member, organization, user } from "./schema/auth.ts";
import { customDomain } from "./schema/custom-domain.ts";
import { board } from "./schema/feedback.ts";
import { form, formVersion } from "./schema/form.ts";
import { outbox } from "./schema/outbox.ts";
import { project } from "./schema/project.ts";
import { testimonialWall } from "./schema/testimonial.ts";
import { usageCounter } from "./schema/usage.ts";
import type { WorkspaceId } from "./tenant.ts";
import { queueAvatarsDelete } from "./testimonial.ts";
import { projectsWithWalls, queueAccountWalls, queueWallsDelete } from "./wall-build.ts";

// Tenant repository for a workspace's own settings (Phase 2 slice 5): rename, export and
// delete. Callers check the role (core canManageWorkspace); these scope every statement
// to the workspace id they are given.

export type ChangeWorkspaceResult = { ok: true } | { ok: false; error: "not_found" };
/** `jobIds`: outbox rows to enqueue (KV copies and stored files to remove); often none. */
export type DeleteWorkspaceResult =
  | { ok: true; jobIds: string[] }
  | { ok: false; error: "not_found" };

export async function renameWorkspace(
  workspaceId: WorkspaceId,
  db: Db,
  name: string,
): Promise<ChangeWorkspaceResult> {
  const rows = await db
    .update(organization)
    .set({ name })
    .where(eq(organization.id, workspaceId))
    .returning({ id: organization.id });
  return rows.length > 0 ? { ok: true } : { ok: false, error: "not_found" };
}

// Everything the workspace holds, for the export. Leaves out sessions, sign-in accounts,
// rate limits and the outbox: those are about signing in and delivery, not the
// workspace's content. Read in one transaction so the parts agree with each other.
export async function readWorkspaceExport(
  workspaceId: WorkspaceId,
  db: Db,
): Promise<WorkspaceRecords | null> {
  return db.transaction(
    async (tx) => {
      const [workspace] = await tx
        .select({ id: organization.id, name: organization.name, createdAt: organization.createdAt })
        .from(organization)
        .where(eq(organization.id, workspaceId));
      if (!workspace) return null;
      const members = await tx
        .select({
          name: user.name,
          email: user.email,
          role: member.role,
          joinedAt: member.createdAt,
        })
        .from(member)
        .innerJoin(user, eq(user.id, member.userId))
        .where(eq(member.organizationId, workspaceId))
        .orderBy(asc(member.createdAt), asc(member.id));
      const projects = await tx
        .select({
          id: project.id,
          name: project.name,
          slug: project.slug,
          createdAt: project.createdAt,
        })
        .from(project)
        .where(eq(project.workspaceId, workspaceId))
        .orderBy(asc(project.createdAt), asc(project.id));
      const forms = await tx
        .select({
          id: form.id,
          projectId: form.projectId,
          name: form.name,
          slug: form.slug,
          status: form.status,
          draft: form.draftSchema,
          publishedVersionId: form.publishedVersionId,
          createdAt: form.createdAt,
          updatedAt: form.updatedAt,
        })
        .from(form)
        .where(eq(form.workspaceId, workspaceId))
        .orderBy(asc(form.createdAt), asc(form.id));
      const formVersions = await tx
        .select({
          id: formVersion.id,
          formId: formVersion.formId,
          number: formVersion.number,
          schema: formVersion.schema,
          createdAt: formVersion.createdAt,
        })
        .from(formVersion)
        .where(eq(formVersion.workspaceId, workspaceId))
        .orderBy(asc(formVersion.formId), asc(formVersion.number));
      const usage = await tx
        .select({
          metric: usageCounter.metric,
          period: usageCounter.period,
          count: usageCounter.count,
        })
        .from(usageCounter)
        .where(eq(usageCounter.workspaceId, workspaceId))
        .orderBy(asc(usageCounter.period), asc(usageCounter.metric));
      return { workspace, members, projects, forms, formVersions, usage };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

// Deletes the workspace and everything in it. The organization row's foreign keys cascade
// to members, invitations, projects, forms, versions and usage counters; outbox rows have
// no foreign key (auth.* rows have no workspace), so they go first in the same
// transaction, sealed payloads included. A project created at the same moment either
// commits first and is cascaded, or waits on the organization row and then fails its
// foreign key check. Later phases add their own cleanup here (DECISIONS.md, slice 5):
// published versions' KV copies go by one snapshot.delete job and stored files (forms'
// uploads, then testimonials' avatars) by files.delete jobs (`jobIds`), added after the
// workspace's other outbox rows are gone. Their rows keep the deleted workspace's id, which has no foreign key, and hold only ids.
export async function deleteWorkspace(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
): Promise<DeleteWorkspaceResult> {
  return db.transaction(async (tx): Promise<DeleteWorkspaceResult> => {
    // Outbox rows before forms: a form.snapshot job locks its outbox row and then its form,
    // so taking them in the same order cannot deadlock with it.
    await tx.delete(outbox).where(eq(outbox.workspaceId, workspaceId));
    const forms = await lockForms(workspaceId, tx, eq(form.workspaceId, workspaceId));
    const jobIds = await queueFormCleanup(workspaceId, tx, key, forms);
    const avatars = await queueAvatarsDelete(workspaceId, tx, key, sql`true`);
    if (avatars) jobIds.push(avatars);
    const domains = await queueDomainCleanup(
      workspaceId,
      tx,
      key,
      eq(customDomain.workspaceId, workspaceId),
    );
    if (domains) jobIds.push(domains);
    const boardJob = await queueBoardDelete(
      tx,
      key,
      workspaceId,
      await boardSlugs(tx, eq(board.workspaceId, workspaceId)),
    );
    if (boardJob) jobIds.push(boardJob);
    const wallsJob = await queueWallsDelete(tx, key, workspaceId, {
      projectSlugs: await projectsWithWalls(tx, eq(testimonialWall.workspaceId, workspaceId)),
    });
    if (wallsJob) jobIds.push(wallsJob);
    // Read before the memberships go with the workspace.
    const [owner] = await tx
      .select({ userId: member.userId })
      .from(member)
      .where(and(eq(member.organizationId, workspaceId), eq(member.role, "owner")));
    const rows = await tx
      .delete(organization)
      .where(eq(organization.id, workspaceId))
      .returning({ id: organization.id });
    if (rows.length === 0) return { ok: false, error: "not_found" };
    // Fewer projects in the account can unlock one in another of its workspaces.
    if (owner) {
      jobIds.push(...(await queueAccountBoards(tx, key, { userId: owner.userId })));
      jobIds.push(...(await queueAccountWalls(tx, key, { userId: owner.userId })));
    }
    return { ok: true, jobIds };
  });
}
