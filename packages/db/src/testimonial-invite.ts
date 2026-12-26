import {
  INVITES_PAGE,
  INVITES_WAITING_MAX,
  type InviteShow,
  type InviteState,
  type InvitesAdded,
} from "@papertwig/core/testimonial-invite";
import { and, count, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import type { Db } from "./outbox.ts";
import { project } from "./schema/project.ts";
import { testimonialInvite as invite } from "./schema/testimonial-invite.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for a project's invites to leave a testimonial (Phase 10; core
// testimonial-invite.ts). Sending them is the jobs Worker's (testimonial-invite-send.ts).

const own = (workspaceId: WorkspaceId, projectId: string) =>
  and(eq(invite.workspaceId, workspaceId), eq(invite.projectId, projectId));

/** Not sent yet, and going to be. */
const waiting = and(isNull(invite.sentAt), isNull(invite.unsubscribedAt), isNull(invite.failedAt));

const SHOWN = {
  all: undefined,
  quiet: and(isNotNull(invite.sentAt), isNull(invite.repliedAt)),
  replied: isNotNull(invite.repliedAt),
} as const satisfies Record<InviteShow, unknown>;

export type Invite = {
  id: string;
  email: string;
  state: InviteState;
  /** When that happened. */
  at: Date;
  /** It never went out (removeInvite). */
  removable: boolean;
};

export type InviteOverview = {
  /** The project's testimonial page is on; none are sent while it is off. */
  open: boolean;
  counts: Record<InviteShow, number>;
  invites: Invite[];
  page: number;
  /** The message of the latest invite, to start the next from; null before the first. */
  message: string | null;
};

/** A page of the project's invites, newest first; null when there is no such project. */
export async function inviteOverview(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  input: { show: InviteShow; page: number },
): Promise<InviteOverview | null> {
  const [found] = await db
    .select({ open: project.testimonialsOpen })
    .from(project)
    .where(and(eq(project.workspaceId, workspaceId), eq(project.id, projectId)));
  if (!found) return null;
  const mine = own(workspaceId, projectId);
  const [counts] = await db
    .select({
      all: count(),
      quiet: sql<number>`count(*) filter (where ${SHOWN.quiet})::int`,
      replied: sql<number>`count(*) filter (where ${SHOWN.replied})::int`,
    })
    .from(invite)
    .where(mine);
  const all = counts ?? { all: 0, quiet: 0, replied: 0 };
  const page = Math.min(input.page, Math.max(1, Math.ceil(all[input.show] / INVITES_PAGE)));
  const rows = await db
    .select()
    .from(invite)
    .where(and(mine, SHOWN[input.show]))
    .orderBy(desc(invite.id))
    .limit(INVITES_PAGE)
    .offset((page - 1) * INVITES_PAGE);
  const [last] = await db
    .select({ message: invite.message })
    .from(invite)
    .where(mine)
    .orderBy(desc(invite.id))
    .limit(1);
  return {
    open: found.open,
    counts: all,
    invites: rows.map((r) => ({
      id: r.id,
      email: r.email,
      removable: !r.sentAt,
      ...stateOf(r),
    })),
    page,
    message: last?.message ?? null,
  };
}

/** The last thing that happened to an invite. A reply counts most, then what stops the emails. */
function stateOf(r: typeof invite.$inferSelect): Pick<Invite, "state" | "at"> {
  if (r.repliedAt) return { state: "replied", at: r.repliedAt };
  if (r.unsubscribedAt) return { state: "unsubscribed", at: r.unsubscribedAt };
  if (r.failedAt) return { state: "failed", at: r.failedAt };
  if (r.remindedAt) return { state: "reminded", at: r.remindedAt };
  if (r.sentAt) return { state: "sent", at: r.sentAt };
  return { state: "waiting", at: r.createdAt };
}

export type AddInvitesResult =
  | ({ ok: true } & InvitesAdded)
  | { ok: false; error: "not_found" | "waiting" };

/**
 * Adds an invite for each address the project never invited; the jobs Worker sends them. One
 * that was invited before, or unsubscribed, is left as it is.
 */
export async function addInvites(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  input: { emails: readonly string[]; message: string },
): Promise<AddInvitesResult> {
  return db.transaction(async (tx): Promise<AddInvitesResult> => {
    // The project's row is the lock, so two adds at once cannot both take the last places.
    const [found] = await tx
      .select({ id: project.id })
      .from(project)
      .where(and(eq(project.workspaceId, workspaceId), eq(project.id, projectId)))
      .for("update");
    if (!found) return { ok: false, error: "not_found" };
    const mine = own(workspaceId, projectId);
    const known = await tx
      .select({ email: invite.email, unsubscribedAt: invite.unsubscribedAt })
      .from(invite)
      .where(and(mine, inArray(invite.email, [...input.emails])));
    const before = new Set(known.map((k) => k.email));
    const fresh = input.emails.filter((email) => !before.has(email));
    const [held] = await tx.select({ n: count() }).from(invite).where(and(mine, waiting));
    if (fresh.length > 0 && (held?.n ?? 0) + fresh.length > INVITES_WAITING_MAX)
      return { ok: false, error: "waiting" };
    if (fresh.length > 0) {
      await tx.insert(invite).values(
        fresh.map((email) => ({
          id: uuidv7(),
          workspaceId,
          projectId,
          email,
          message: input.message,
        })),
      );
    }
    const unsubscribed = known.filter((k) => k.unsubscribedAt).length;
    return { ok: true, added: fresh.length, known: known.length - unsubscribed, unsubscribed };
  });
}

/**
 * Forgets an invite that never went out: still waiting, or refused by its address. One that
 * did stays, so its links work and nobody is asked again. False: there is none to remove.
 */
export async function removeInvite(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  id: string,
): Promise<boolean> {
  const gone = await db
    .delete(invite)
    .where(and(own(workspaceId, projectId), eq(invite.id, id), isNull(invite.sentAt)))
    .returning({ id: invite.id });
  return gone.length > 0;
}
