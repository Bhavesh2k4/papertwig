import type { PlanKey } from "@papertwig/core";
import {
  INVITE_DAILY_EMAILS,
  type InvitePayload,
  inviteExpiry,
  mayResend,
  seatAllowance,
} from "@papertwig/core/invite";
import { and, asc, eq, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { lockAccount, seatsTaken } from "./account.ts";
import { type Db, insertOutbox, type Tx } from "./outbox.ts";
import { invitation, member, rateLimit, user } from "./schema/auth.ts";
import type { WorkspaceId } from "./tenant.ts";
import { workspaceBilling } from "./workspace.ts";

// Invites to a workspace (Phase 6b slice 3b), by its owner; the app checks the role. Each
// send writes a new token's hash and a sealed `workspace.invite` outbox row with the link,
// so a resend replaces the old link. Seats and the day's emails are counted per account,
// under the account's "invite" lock so two invites at once cannot both take the last seat.

export type Invite = { id: string; email: string; expiresAt: Date; sentAt: Date };

/** Invites still waiting, newest first; an expired one shows until it is resent or cancelled. */
export async function listInvites(workspaceId: WorkspaceId, db: Db): Promise<Invite[]> {
  const rows = await db
    .select({
      id: invitation.id,
      email: invitation.email,
      expiresAt: invitation.expiresAt,
      sentAt: invitation.sentAt,
      createdAt: invitation.createdAt,
    })
    .from(invitation)
    .where(and(eq(invitation.organizationId, workspaceId), eq(invitation.status, "pending")))
    .orderBy(asc(invitation.createdAt));
  return rows
    .map((r) => ({
      id: r.id,
      email: r.email,
      expiresAt: r.expiresAt,
      sentAt: r.sentAt ?? r.createdAt,
    }))
    .reverse();
}

/** The account's seats: in use, and how many it has (the plan's plus extra seats). */
export async function inviteSeats(
  workspaceId: WorkspaceId,
  db: Db,
  now: Date,
): Promise<{ used: number; limit: number; plan: PlanKey }> {
  return db.transaction(async (tx) => {
    const billing = await workspaceBilling(tx, workspaceId);
    return {
      used: await seatsTaken(tx, workspaceId, now),
      limit: seatAllowance(billing.plan, billing.extraSeats),
      plan: billing.plan,
    };
  });
}

export type SendInput = {
  /** The new link's token hash, and the link itself (for the sealed email). */
  tokenHash: string;
  url: string;
  inviter: { id: string; email: string; name: string };
  workspaceName: string;
  now: Date;
};

export type InviteFailure =
  | { ok: false; error: "self" | "member" | "pending" | "daily" | "resend_soon" | "not_found" }
  | { ok: false; error: "seats"; limit: number; used: number };

type Sent = { ok: true; jobId: string };

// One more invite email from this inviter today, unless they've sent the day's
// INVITE_DAILY_EMAILS (a fixed 24-hour window in Better Auth's rate_limit table, as the
// sign-in links' cap does). True while within it.
async function takeDailyEmail(tx: Tx, inviterId: string, now: Date): Promise<boolean> {
  const ms = now.getTime();
  const expired = sql`${rateLimit.lastRequest} <= ${ms - 86_400_000}::bigint`;
  const [row] = await tx
    .insert(rateLimit)
    .values({ id: uuidv7(), key: `invite-email:${inviterId}`, count: 1, lastRequest: ms })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        count: sql`case when ${expired} then 1 else ${rateLimit.count} + 1 end`,
        lastRequest: sql`case when ${expired} then ${ms}::bigint else ${rateLimit.lastRequest} end`,
      },
    })
    .returning({ count: rateLimit.count });
  return (row?.count ?? 1) <= INVITE_DAILY_EMAILS;
}

// Room for `email`: an address that already holds a seat in the account takes no other.
async function seatFor(
  tx: Tx,
  workspaceId: WorkspaceId,
  email: string,
  now: Date,
): Promise<InviteFailure | null> {
  if ((await seatsTaken(tx, workspaceId, now, email)) > 0) return null;
  const billing = await workspaceBilling(tx, workspaceId);
  const limit = seatAllowance(billing.plan, billing.extraSeats);
  const used = await seatsTaken(tx, workspaceId, now);
  return used < limit ? null : { ok: false, error: "seats", limit, used };
}

async function queueEmail(
  workspaceId: WorkspaceId,
  tx: Tx,
  key: CryptoKey,
  email: string,
  input: SendInput,
): Promise<string> {
  const payload: InvitePayload = {
    email,
    url: input.url,
    workspaceName: input.workspaceName,
    inviterName: input.inviter.name || input.inviter.email,
  };
  return (await insertOutbox(workspaceId, tx, key, "workspace.invite", payload)).id;
}

/** Invites `email` (lower-cased) to the workspace as a member. */
export async function createInvite(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  email: string,
  input: SendInput,
): Promise<Sent | InviteFailure> {
  if (email === input.inviter.email.toLowerCase()) return { ok: false, error: "self" };
  return db.transaction(async (tx): Promise<Sent | InviteFailure> => {
    await lockAccount(tx, workspaceId, "invite");
    const [inside] = await tx
      .select({ id: member.id })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .where(and(eq(member.organizationId, workspaceId), sql`lower(${user.email}) = ${email}`))
      .limit(1);
    if (inside) return { ok: false, error: "member" };
    const [waiting] = await tx
      .select({ id: invitation.id })
      .from(invitation)
      .where(
        and(
          eq(invitation.organizationId, workspaceId),
          eq(invitation.email, email),
          eq(invitation.status, "pending"),
        ),
      )
      .limit(1);
    if (waiting) return { ok: false, error: "pending" };
    const noSeat = await seatFor(tx, workspaceId, email, input.now);
    if (noSeat) return noSeat;
    if (!(await takeDailyEmail(tx, input.inviter.id, input.now))) {
      return { ok: false, error: "daily" };
    }
    await tx.insert(invitation).values({
      id: uuidv7(),
      organizationId: workspaceId,
      email,
      role: "member",
      status: "pending",
      expiresAt: inviteExpiry(input.now),
      createdAt: input.now,
      inviterId: input.inviter.id,
      tokenHash: input.tokenHash,
      sentAt: input.now,
    });
    return { ok: true, jobId: await queueEmail(workspaceId, tx, key, email, input) };
  });
}

/** Sends a waiting invite again with a new link, valid 7 days from now; the old link stops. */
export async function resendInvite(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  invitationId: string,
  input: SendInput,
): Promise<Sent | InviteFailure> {
  return db.transaction(async (tx): Promise<Sent | InviteFailure> => {
    await lockAccount(tx, workspaceId, "invite");
    const [row] = await tx
      .select({
        email: invitation.email,
        expiresAt: invitation.expiresAt,
        sentAt: invitation.sentAt,
        createdAt: invitation.createdAt,
      })
      .from(invitation)
      .where(
        and(
          eq(invitation.id, invitationId),
          eq(invitation.organizationId, workspaceId),
          eq(invitation.status, "pending"),
        ),
      )
      .for("update");
    if (!row) return { ok: false, error: "not_found" };
    if (!mayResend(row.sentAt ?? row.createdAt, input.now)) {
      return { ok: false, error: "resend_soon" };
    }
    // An expired invite holds no seat, so sending it again needs one.
    if (row.expiresAt <= input.now) {
      const noSeat = await seatFor(tx, workspaceId, row.email, input.now);
      if (noSeat) return noSeat;
    }
    if (!(await takeDailyEmail(tx, input.inviter.id, input.now))) {
      return { ok: false, error: "daily" };
    }
    await tx
      .update(invitation)
      .set({ tokenHash: input.tokenHash, sentAt: input.now, expiresAt: inviteExpiry(input.now) })
      .where(eq(invitation.id, invitationId));
    return { ok: true, jobId: await queueEmail(workspaceId, tx, key, row.email, input) };
  });
}

/** Cancels a waiting invite: its link stops working and its seat frees. */
export async function cancelInvite(
  workspaceId: WorkspaceId,
  db: Db,
  invitationId: string,
): Promise<boolean> {
  const rows = await db
    .update(invitation)
    .set({ status: "canceled" })
    .where(
      and(
        eq(invitation.id, invitationId),
        eq(invitation.organizationId, workspaceId),
        eq(invitation.status, "pending"),
      ),
    )
    .returning({ id: invitation.id });
  return rows.length > 0;
}
