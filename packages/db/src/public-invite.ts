import { and, eq, or, sql } from "drizzle-orm";
import type { Db, Tx } from "./outbox.ts";
import { project } from "./schema/project.ts";
import { testimonialInvite as invite } from "./schema/testimonial-invite.ts";

// An invited customer on the project's pages host (Phase 10; core testimonial-invite.ts): the
// link in their email, their reply, and unsubscribing. Not a tenant repository: the workspace
// comes from the host's project, and the invite from a link we signed.

export type InvitedCustomer = { id: string; email: string; projectName: string };

/** Who the invite went to, on the host's project; null when there is none. */
export async function invitedCustomer(
  db: Db,
  projectSlug: string,
  id: string,
): Promise<InvitedCustomer | null> {
  const [row] = await db
    .select({ id: invite.id, email: invite.email, projectName: project.name })
    .from(invite)
    .innerJoin(
      project,
      and(eq(project.workspaceId, invite.workspaceId), eq(project.id, invite.projectId)),
    )
    .where(and(eq(invite.id, id), eq(project.slug, projectSlug)));
  return row ?? null;
}

/** Marks who sent a testimonial as replied: by their link, or by an email proved theirs. */
export async function inviteReplied(
  tx: Tx,
  found: { workspaceId: string; projectId: string },
  by: { inviteId: string | undefined; email: string | undefined },
): Promise<void> {
  if (!by.inviteId && !by.email) return;
  await tx
    .update(invite)
    .set({ repliedAt: sql`coalesce(${invite.repliedAt}, now())` })
    .where(
      and(
        eq(invite.workspaceId, found.workspaceId),
        eq(invite.projectId, found.projectId),
        or(
          by.inviteId ? eq(invite.id, by.inviteId) : undefined,
          by.email ? eq(invite.email, by.email) : undefined,
        ),
      ),
    );
}

/** No more emails from this project's invites; false when there is no such invite. */
export async function stopInvites(db: Db, projectSlug: string, id: string): Promise<boolean> {
  const rows = await db
    .update(invite)
    .set({ unsubscribedAt: sql`coalesce(${invite.unsubscribedAt}, now())` })
    .from(project)
    .where(
      and(
        eq(invite.id, id),
        eq(project.slug, projectSlug),
        eq(invite.workspaceId, project.workspaceId),
        eq(invite.projectId, project.id),
      ),
    )
    .returning({ id: invite.id });
  return rows.length > 0;
}
