import type { EmailCodePayload } from "@papertwig/core/email-code";
import {
  CODE_AGAIN_MS,
  CODE_KEPT_MS,
  CODE_LIVE_MS,
  CODE_TRIES,
  CODES_PER_ADDRESS,
  CODES_PER_FORM,
  hashEmailCode,
  newEmailCode,
} from "@papertwig/core/email-code";
import { and, count, eq, gt, isNotNull, isNull, lt, max, sql } from "drizzle-orm";
import { type Db, insertResolvedOutbox } from "./outbox.ts";
import { emailCode } from "./schema/form.ts";

// Codes that confirm a visitor's email (core email-code.ts), for the pages Worker. Not a tenant
// repository: the workspace and form come from the published form the host and path resolve to
// (findSubmitTarget), or the project from the host, never from request input, and every statement is scoped by them.

const HOUR_MS = 60 * 60 * 1000;
const ago = (now: Date, ms: number) => new Date(now.getTime() - ms);

/** Where a code is asked for: a form, or a project's testimonial page. */
export type CodePlace = { formId: string } | { projectId: string };
const at = (place: CodePlace) =>
  "formId" in place ? eq(emailCode.formId, place.formId) : eq(emailCode.projectId, place.projectId);

export type SendCodeResult =
  | { ok: true; id: string; jobId: string }
  | { ok: false; error: "too_soon" | "too_many" };

/** Stores a new code for `email` and the sealed job that sends it, within the hour's limits. */
export async function sendEmailCode(
  db: Db,
  workspaceId: string,
  input: { place: CodePlace; name: string; email: string; key: CryptoKey; now: Date },
): Promise<SendCodeResult> {
  const { place, name, email, key, now } = input;
  return db.transaction(async (tx): Promise<SendCodeResult> => {
    // Two asks at once for one address take turns, so both cannot pass the limits below.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`email_code:${workspaceId}:${email}`}, 0))`,
    );
    const since = gt(emailCode.sentAt, ago(now, HOUR_MS));
    const [address] = await tx
      .select({ n: count(), last: max(emailCode.sentAt) })
      .from(emailCode)
      .where(and(eq(emailCode.workspaceId, workspaceId), eq(emailCode.email, email), since));
    if (address?.last && address.last > ago(now, CODE_AGAIN_MS))
      return { ok: false, error: "too_soon" };
    if ((address?.n ?? 0) >= CODES_PER_ADDRESS) return { ok: false, error: "too_many" };
    const [sent] = await tx
      .select({ n: count() })
      .from(emailCode)
      .where(and(eq(emailCode.workspaceId, workspaceId), at(place), since));
    if ((sent?.n ?? 0) >= CODES_PER_FORM) return { ok: false, error: "too_many" };

    // Random, not time-ordered: the id is what proves the email once it is confirmed.
    const id = crypto.randomUUID();
    const code = newEmailCode();
    await tx.insert(emailCode).values({
      id,
      workspaceId,
      ...place,
      email,
      codeHash: await hashEmailCode(id, code),
      sentAt: now,
    });
    const until = new Date(now.getTime() + CODE_LIVE_MS).toISOString();
    const payload: EmailCodePayload = { email, code, formName: name, until };
    const job = await insertResolvedOutbox(workspaceId, tx, key, "form.email_code", payload);
    return { ok: true, id, jobId: job.id };
  });
}

/** Takes one guess. The count goes up first, in one statement, so guesses at once all count. */
export async function checkEmailCode(
  db: Db,
  workspaceId: string,
  input: { place: CodePlace; id: string; code: string; now: Date },
): Promise<"ok" | "wrong" | "expired"> {
  const { place, id, code, now } = input;
  const row = and(eq(emailCode.workspaceId, workspaceId), at(place), eq(emailCode.id, id));
  const [guess] = await db
    .update(emailCode)
    .set({ tries: sql`${emailCode.tries} + 1` })
    .where(
      and(
        row,
        isNull(emailCode.confirmedAt),
        gt(emailCode.sentAt, ago(now, CODE_LIVE_MS)),
        lt(emailCode.tries, CODE_TRIES),
      ),
    )
    .returning({ hash: emailCode.codeHash, tries: emailCode.tries });
  if (!guess) return "expired";
  if (guess.hash !== (await hashEmailCode(id, code)))
    return guess.tries >= CODE_TRIES ? "expired" : "wrong";
  await db.update(emailCode).set({ confirmedAt: now }).where(row);
  return "ok";
}

/**
 * An email Google proved (core google-email.ts), kept as a code already typed in, so the submit
 * routes check it as any other. The code itself is thrown away: a confirmed row takes no guesses.
 */
export async function keepProvedEmail(
  db: Db,
  workspaceId: string,
  input: { place: CodePlace; email: string; now: Date },
): Promise<string> {
  const id = crypto.randomUUID();
  await db.insert(emailCode).values({
    id,
    workspaceId,
    ...input.place,
    email: input.email,
    codeHash: await hashEmailCode(id, newEmailCode()),
    sentAt: input.now,
    confirmedAt: input.now,
  });
  return id;
}

/** Whether `id` is a code for this place and address that was typed in within the day. */
export async function isEmailConfirmed(
  db: Db,
  workspaceId: string,
  input: { place: CodePlace; id: string; email: string; now: Date },
): Promise<boolean> {
  const [row] = await db
    .select({ id: emailCode.id })
    .from(emailCode)
    .where(
      and(
        eq(emailCode.workspaceId, workspaceId),
        at(input.place),
        eq(emailCode.id, input.id),
        eq(emailCode.email, input.email),
        isNotNull(emailCode.confirmedAt),
        gt(emailCode.sentAt, ago(input.now, CODE_KEPT_MS)),
      ),
    );
  return row !== undefined;
}

/** The jobs Worker's hourly cleanup, all workspaces: codes over a day old. */
export async function deleteOldEmailCodes(db: Db, now: Date): Promise<number> {
  const gone = await db
    .delete(emailCode)
    .where(lt(emailCode.sentAt, ago(now, CODE_KEPT_MS)))
    .returning({ id: emailCode.id });
  return gone.length;
}
