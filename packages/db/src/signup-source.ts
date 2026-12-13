import type { SignupSource } from "@papertwig/core/badge";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { Db } from "./outbox.ts";
import { user } from "./schema/auth.ts";

// Where a new account came from (Phase 5 slice 2; core badge.ts). Not a tenant query: it
// writes the signed-in user's own row, found from the session, never from request input.

/** How long after creating an account its source may still be recorded. */
export const SIGNUP_SOURCE_WINDOW = "1 hour";

/**
 * Records the source of this user's signup: once, and only while the account is new. True
 * when it was recorded; false when a source was already set or the account is older.
 */
export async function recordSignupSource(
  db: Db,
  userId: string,
  source: SignupSource,
): Promise<boolean> {
  const rows = await db
    .update(user)
    .set({ signupSource: source })
    .where(
      and(
        eq(user.id, userId),
        isNull(user.signupSource),
        gt(user.createdAt, sql`now() - ${SIGNUP_SOURCE_WINDOW}::interval`),
      ),
    )
    .returning({ id: user.id });
  return rows.length === 1;
}
