import { and, asc, eq, sql } from "drizzle-orm";
import type { Db } from "./outbox.ts";
import { member, user } from "./schema/auth.ts";
import { projectStar } from "./schema/project.ts";
import type { WorkspaceId } from "./tenant.ts";

// The people in a workspace (Phase 6b slice 3a): its owner and members. Invites, which add
// members, arrive in slice 3b. Only the owner removes people; a member can leave. The owner
// never leaves their own workspace (they delete it instead).

export type Person = {
  /** The membership row's id: what Remove sends, never the user's id. */
  id: string;
  userId: string;
  name: string;
  email: string;
  role: string;
  joinedAt: Date;
};

/** Everyone in the workspace, owner first, then by when they joined. */
export async function listPeople(workspaceId: WorkspaceId, db: Db): Promise<Person[]> {
  return db
    .select({
      id: member.id,
      userId: member.userId,
      name: user.name,
      email: user.email,
      role: member.role,
      joinedAt: member.createdAt,
    })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(eq(member.organizationId, workspaceId))
    .orderBy(sql`${member.role} = 'owner' desc`, asc(member.createdAt), asc(member.id));
}

/** How many people are in the workspace, owner included. */
export async function peopleCount(workspaceId: WorkspaceId, db: Db): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(member)
    .where(eq(member.organizationId, workspaceId));
  return row?.n ?? 0;
}

// Drops a member and the stars they left on this workspace's projects. Only a "member"
// row goes: an owner's is never removed here. False when there was none.
async function dropMember(
  workspaceId: WorkspaceId,
  db: Db,
  where: ReturnType<typeof and>,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [gone] = await tx
      .delete(member)
      .where(and(eq(member.organizationId, workspaceId), eq(member.role, "member"), where))
      .returning({ userId: member.userId });
    if (!gone) return false;
    await tx
      .delete(projectStar)
      .where(and(eq(projectStar.workspaceId, workspaceId), eq(projectStar.userId, gone.userId)));
    return true;
  });
}

/** The owner removes a member, by membership id. */
export function removeMember(
  workspaceId: WorkspaceId,
  db: Db,
  membershipId: string,
): Promise<boolean> {
  return dropMember(workspaceId, db, eq(member.id, membershipId));
}

/** A member leaves the workspace. */
export function leaveWorkspace(workspaceId: WorkspaceId, db: Db, userId: string): Promise<boolean> {
  return dropMember(workspaceId, db, eq(member.userId, userId));
}
