import {
  type FormDefinition,
  PermanentError,
  RESPONSE_EMAILS_PER_HOUR,
  ResponseEmailPayload,
  THANK_YOU_EVERY_MS,
} from "@papertwig/core";
import { settingsOf, thankYouQuestion, withPlan } from "@papertwig/core/form-access";
import type { PlanKey } from "@papertwig/core/plans";
import type { OutboxHandlers, OutboxJob, Tx } from "@papertwig/db/outbox";
import type { ResponseForEmail } from "@papertwig/db/response-email";
import {
  type EmailContent,
  IDEMPOTENCY_KEY_USED,
  responseNotifyEmail,
  type SendResult,
  thankYouEmail,
} from "@papertwig/email";
import { log } from "@papertwig/platform/log";
import { z } from "zod";
import { logSendFailure } from "./send-failure.ts";

const HOUR_MS = 3600_000;

export type ResponseEmailDeps = {
  send: (
    message: { from: string; to: string } & EmailContent,
    idempotencyKey: string,
  ) => Promise<SendResult>;
  from: string;
  appUrl: string;
  owners: (tx: Tx, workspaceId: string) => Promise<{ userId: string; email: string }[]>;
  plan: (tx: Tx, workspaceId: string) => Promise<PlanKey>;
  takeEmail: (tx: Tx, workspaceId: string) => Promise<boolean>;
  readResponse: (
    tx: Tx,
    workspaceId: string,
    response: { submissionId: string; createdAt: Date },
  ) => Promise<ResponseForEmail | null>;
  acceptedBetween: (
    tx: Tx,
    workspaceId: string,
    formId: string,
    since: Date,
    before: Date,
  ) => Promise<number>;
  addressAnsweredBetween: (
    tx: Tx,
    workspaceId: string,
    query: {
      formId: string;
      questionId: string;
      address: string;
      exceptId: string;
      since: Date;
      before: Date;
    },
  ) => Promise<boolean>;
};

type Ready = {
  workspaceId: string;
  submissionId: string;
  createdAt: Date;
  response: ResponseForEmail;
  /** The response's version as this plan allows it today (a downgrade stops the emails). */
  live: FormDefinition;
};

// The instant email to the owners and the thank-you to the responder (Phase 6 slice 4b,
// DECISIONS 2026-12-17). Both read the response under the row's workspace (never the
// payload's), check the plan and the form's settings again, stop past 100 accepted
// responses to the form in the hour before, and take one email of the month per email
// sent: with none left it is skipped, not sent later. A failed send rolls the count back
// with the job's transaction; a retry is not sent twice (key: job, and owner).
export function responseEmailHandlers(
  deps: ResponseEmailDeps,
): Pick<OutboxHandlers, "response.notify" | "response.thank_you"> {
  return {
    "response.notify": async (job, tx) => {
      const ready = await prepare(job, tx, deps, (live) => settingsOf(live).notify);
      if (!ready) return;
      const content = responseNotifyEmail({
        formName: ready.response.formName,
        url: new URL(`/dashboard/forms/${ready.response.formId}/responses`, deps.appUrl).href,
      });
      let sent = 0;
      let refused: string | null = null;
      for (const to of await deps.owners(tx, ready.workspaceId)) {
        if (!(await deps.takeEmail(tx, ready.workspaceId))) {
          log.info("response.notify.over_allowance", { jobId: job.id });
          break;
        }
        const result = await deps.send(
          { from: deps.from, to: to.email, ...content },
          `response-notify/${job.id}/${to.userId}`,
        );
        if (result.ok || result.code === IDEMPOTENCY_KEY_USED) {
          sent += 1;
          continue;
        }
        logSendFailure(job.id, result);
        if (!result.permanent) throw new Error("email send failed");
        refused = result.code; // this address cannot get it; the others still do
      }
      if (sent === 0 && refused) throw new PermanentError(refused);
    },
    "response.thank_you": async (job, tx) => {
      const ready = await prepare(
        job,
        tx,
        deps,
        (live, kind) => kind !== "waitlist" && thankYouQuestion(live) !== null,
      );
      if (!ready) return;
      const questionId = thankYouQuestion(ready.live);
      const answer = questionId ? ready.response.answers[questionId] : undefined;
      const address = z.email().safeParse(typeof answer === "string" ? answer.trim() : "");
      if (!questionId || !address.success) return;
      const repeat = await deps.addressAnsweredBetween(tx, ready.workspaceId, {
        formId: ready.response.formId,
        questionId,
        address: address.data,
        exceptId: ready.submissionId,
        since: new Date(ready.createdAt.getTime() - THANK_YOU_EVERY_MS),
        before: ready.createdAt,
      });
      if (repeat) {
        log.info("response.thank_you.repeat", { jobId: job.id });
        return;
      }
      if (!(await deps.takeEmail(tx, ready.workspaceId))) {
        log.info("response.thank_you.over_allowance", { jobId: job.id });
        return;
      }
      const content = thankYouEmail({
        formName: ready.response.formName,
        message: settingsOf(ready.live).thankYou.message ?? "",
      });
      const result = await deps.send(
        { from: deps.from, to: address.data, ...content },
        `response-thanks/${job.id}`,
      );
      if (result.ok || result.code === IDEMPOTENCY_KEY_USED) return;
      logSendFailure(job.id, result);
      if (result.permanent) throw new PermanentError(result.code);
      throw new Error("email send failed");
    },
  };
}

/** The response, if accepted, its settings still asking for the email, and under the cap. */
async function prepare(
  job: OutboxJob,
  tx: Tx,
  deps: ResponseEmailDeps,
  wanted: (live: FormDefinition, kind: ResponseForEmail["kind"]) => boolean,
): Promise<Ready | null> {
  const parsed = ResponseEmailPayload.safeParse(job.data);
  const workspaceId = job.workspaceId;
  if (!parsed.success || !workspaceId) throw new PermanentError("invalid_payload");
  const { submissionId } = parsed.data;
  const createdAt = new Date(parsed.data.createdAt);
  const response = await deps.readResponse(tx, workspaceId, { submissionId, createdAt });
  if (response?.status !== "accepted") return null;
  const live = withPlan(response.schema, await deps.plan(tx, workspaceId));
  if (!wanted(live, response.kind)) return null;
  const since = new Date(createdAt.getTime() - HOUR_MS);
  const before = await deps.acceptedBetween(tx, workspaceId, response.formId, since, createdAt);
  if (before >= RESPONSE_EMAILS_PER_HOUR) {
    log.info(`${job.topic}.hourly_cap`, { jobId: job.id });
    return null;
  }
  return { workspaceId, submissionId, createdAt, response, live };
}
