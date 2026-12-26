import { pagesHost } from "@papertwig/core/pages-url";
import { isHoneypotFilled } from "@papertwig/core/submit";
import {
  type Avatar,
  prepareAvatar,
  SUBMIT_TESTIMONIAL_BODY_BYTES,
  SubmitTestimonialFields,
  type SubmitTestimonialResponse,
  TESTIMONIAL_ERRORS,
  type TestimonialProblems,
  testimonialProblems,
} from "@papertwig/core/testimonial";
import type { TurnstileResult } from "@papertwig/core/turnstile";
import { filePart, readMultipart, textFields } from "@papertwig/core/upload";
import type { InvitedCustomer } from "@papertwig/db/public-invite";
import type { Collection, SaveTestimonialResult } from "@papertwig/db/public-testimonial";
import { type HostSite, projectOfHost } from "./host.ts";

// A visitor's testimonial (Phase 8 slice 1): POST /testimonial/submit on the project's pages
// host or custom domain, as multipart form data with an optional avatar. Its own file, with
// the database, R2, Turnstile and rate limiter passed in, so it is tested without Workers.
//
// The same order as an idea (lib/idea-submit.ts), cheapest refusal first: host, same
// origin, rate limit, body size, fields, the avatar's type (from its bytes, metadata
// removed), Turnstile, honeypot (a filled one is answered as success and nothing is
// stored), the form being on, the email proved theirs (a code, or the link of an invite). Then the avatar goes to R2 under the new testimonial's id and
// the row is saved; if the row is not saved (closed, full, a repeat, an error) the avatar is
// removed again. Testimonials, names and addresses are never logged.

export type TestimonialSubmitDeps = {
  site: HostSite;
  /** False when this visitor has sent too many in the last minute. */
  allow: (key: string) => Promise<boolean>;
  verify: (
    token: string | undefined,
    remoteIp: string | null,
    host: string,
  ) => Promise<TurnstileResult>;
  find: (projectSlug: string) => Promise<Collection | null>;
  newId: () => string;
  putAvatar: (found: Collection, id: string, avatar: Avatar) => Promise<void>;
  removeAvatar: (found: Collection, id: string) => Promise<void>;
  /** Whether `id` is a code for this email, typed in on this project's page within the day. */
  isConfirmed: (found: Collection, id: string, email: string) => Promise<boolean>;
  /** Who an invite's link belongs to, on this project; null when we didn't sign it or it is gone. */
  invited: (projectSlug: string, id: string, token: string) => Promise<InvitedCustomer | null>;
  /** Has the jobs Worker ask about the payment now, not at its next hourly run; never throws. */
  nudgePurchases: () => Promise<void>;
  save: (
    projectSlug: string,
    id: string,
    fields: SubmitTestimonialFields & { inviteId?: string | undefined },
    avatar: { contentType: Avatar["contentType"]; size: number } | null,
  ) => Promise<SaveTestimonialResult>;
};

const reply = (status: number, body: SubmitTestimonialResponse) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });
const refuse = (status: number, message: string, problems?: TestimonialProblems) =>
  reply(status, problems ? { ok: false, message, problems } : { ok: false, message });
const CHECK = "Please check the highlighted fields.";

export async function handleTestimonialSubmit(
  request: Request,
  deps: TestimonialSubmitDeps,
): Promise<Response> {
  const host = request.headers.get("host");
  const projectSlug = host ? await projectOfHost(deps.site, host) : null;
  if (!host || !projectSlug) return refuse(404, TESTIMONIAL_ERRORS.closed);
  // Only the form's own page may send: another site cannot post through a visitor's browser.
  if (request.headers.get("origin") !== `${deps.site.protocol}//${host}`) {
    return refuse(403, TESTIMONIAL_ERRORS.closed);
  }

  const ip = request.headers.get("cf-connecting-ip");
  if (!(await deps.allow(`testimonial:${ip ?? "local"}`))) {
    return refuse(429, TESTIMONIAL_ERRORS.tooMany);
  }

  const form = await readMultipart(request, SUBMIT_TESTIMONIAL_BODY_BYTES);
  if (form === "too_big")
    return refuse(413, TESTIMONIAL_ERRORS.avatarSize, { avatar: TESTIMONIAL_ERRORS.avatarSize });
  if (form === null) return refuse(400, TESTIMONIAL_ERRORS.badRequest);
  const fields = SubmitTestimonialFields.safeParse(textFields(form));
  const bytes = await filePart(form, "avatar");
  const avatar = bytes ? prepareAvatar(bytes) : null;
  if (!fields.success || avatar?.ok === false) {
    const problems = fields.success ? {} : testimonialProblems(fields.error.issues);
    if (avatar?.ok === false) problems.avatar = avatar.message;
    return Object.keys(problems).length > 0
      ? refuse(400, CHECK, problems)
      : refuse(400, TESTIMONIAL_ERRORS.badRequest);
  }

  // As on forms: the token is made on the project's own pages host (by the challenge frame
  // from there on a custom domain).
  const human = await deps.verify(
    fields.data.turnstileToken,
    ip,
    pagesHost(deps.site, projectSlug),
  );
  if (!human.ok) return refuse(403, TESTIMONIAL_ERRORS.human);
  if (isHoneypotFilled(fields.data.website)) return reply(201, { ok: true });

  const found = await deps.find(projectSlug);
  if (!found) return refuse(404, TESTIMONIAL_ERRORS.closed);
  if (found.state !== "open") return refuse(403, TESTIMONIAL_ERRORS.closed);

  // A question its owner switched off is dropped, not refused: the page may have been open
  // since before, and what is kept is what is asked now.
  const { asks } = found.page;
  const email = found.asksEmail ? fields.data.email : "";
  const { emailId, invite, inviteToken } = fields.data;
  const invited =
    invite && inviteToken ? await deps.invited(projectSlug, invite, inviteToken) : null;
  // An invite's link reached this inbox, so it needs no code.
  const proved =
    email === invited?.email || (emailId && (await deps.isConfirmed(found, emailId, email)));
  if (email && !proved) return refuse(400, CHECK, { email: TESTIMONIAL_ERRORS.emailCode });
  const kept = {
    ...fields.data,
    role: asks.role ? fields.data.role : "",
    video: asks.video ? fields.data.video : null,
    email,
    inviteId: invited?.id,
  };
  const id = deps.newId();
  const stored = asks.photo && avatar?.ok ? avatar.avatar : null;
  if (stored) await deps.putAvatar(found, id, stored);
  let saved: SaveTestimonialResult;
  try {
    saved = await deps.save(
      projectSlug,
      id,
      kept,
      stored ? { contentType: stored.contentType, size: stored.bytes.byteLength } : null,
    );
  } catch (err) {
    if (stored) await deps.removeAvatar(found, id);
    throw err;
  }
  if (stored && !(saved.ok && saved.stored)) await deps.removeAvatar(found, id);
  if (saved.ok) {
    if (saved.stored && email) await deps.nudgePurchases();
    return reply(201, { ok: true });
  }
  return refuse(403, TESTIMONIAL_ERRORS.closed);
}
