import { seatAllowance } from "@papertwig/core/invite";
import { and, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { uuidv7 } from "uuidv7";
import { lockAccount, seatsTaken } from "./account.ts";
import type { Db } from "./outbox.ts";
import { invitation, member, organization, user } from "./schema/auth.ts";
import { workspaceBilling } from "./workspace.ts";

// Opening and accepting an invite link (Phase 6b slice 3b). There is no workspace in the
// session yet: the workspace comes from the invitation row the token's hash finds. The
// link works once, until it expires, and only for the invited address.

const inviter = alias(user, "inviter");

export type FoundInvite = {
  workspaceName: string;
  inviterName: string;
  email: string;
  /** Pending and not expired: the only state the page offers to join. */
  live: boolean;
};

export async function findInvite(
  db: Db,
  tokenHash: string,
  now: Date,
): Promise<FoundInvite | null> {
  const [row] = await db
    .select({
      workspaceName: organization.name,
      inviterName: inviter.name,
      inviterEmail: inviter.email,
      email: invitation.email,
      status: invitation.status,
      expiresAt: invitation.expiresAt,
    })
    .from(invitation)
    .innerJoin(organization, eq(organization.id, invitation.organizationId))
    .innerJoin(inviter, eq(inviter.id, invitation.inviterId))
    .where(eq(invitation.tokenHash, tokenHash))
    .limit(1);
  if (!row) return null;
  return {
    workspaceName: row.workspaceName,
    inviterName: row.inviterName || row.inviterEmail,
    email: row.email,
    live: row.status === "pending" && row.expiresAt > now,
  };
}

export type AcceptResult =
  | { ok: true; workspaceId: string }
  | { ok: false; error: "gone" | "wrong_email" | "no_room" };

/**
 * Joins the signed-in user to the invite's workspace as a member. The invite's seat
 * becomes theirs; after a downgrade past the plan's seats, joining is refused.
 */
export async function acceptInvite(
  db: Db,
  tokenHash: string,
  person: { id: string; email: string },
  now: Date,
): Promise<AcceptResult> {
  return db.transaction(async (tx): Promise<AcceptResult> => {
    const [found] = await tx
      .select({ workspaceId: invitation.organizationId })
      .from(invitation)
      .where(eq(invitation.tokenHash, tokenHash));
    if (!found) return { ok: false, error: "gone" };
    await lockAccount(tx, found.workspaceId, "invite");
    const [row] = await tx
      .select({
        id: invitation.id,
        email: invitation.email,
        status: invitation.status,
        expiresAt: invitation.expiresAt,
      })
      .from(invitation)
      .where(eq(invitation.tokenHash, tokenHash))
      .for("update");
    if (row?.status !== "pending" || row.expiresAt <= now) return { ok: false, error: "gone" };
    if (row.email !== person.email.toLowerCase()) return { ok: false, error: "wrong_email" };
    // This invite is counted already; past the limit only after a downgrade.
    const billing = await workspaceBilling(tx, found.workspaceId);
    const limit = seatAllowance(billing.plan, billing.extraSeats);
    if ((await seatsTaken(tx, found.workspaceId, now)) > limit) {
      return { ok: false, error: "no_room" };
    }
    await tx.update(invitation).set({ status: "accepted" }).where(eq(invitation.id, row.id));
    const [already] = await tx
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.organizationId, found.workspaceId), eq(member.userId, person.id)));
    if (!already) {
      await tx.insert(member).values({
        id: uuidv7(),
        organizationId: found.workspaceId,
        userId: person.id,
        role: "member",
        createdAt: now,
      });
    }
    return { ok: true, workspaceId: found.workspaceId };
  });
}
