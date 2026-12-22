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
import { readCapped } from "@papertwig/core/upload";
import type { Collection, SaveTestimonialResult } from "@papertwig/db/public-testimonial";
import { type HostSite, projectOfHost } from "./host.ts";

// A visitor's testimonial (Phase 8 slice 1): POST /testimonial/submit on the project's pages
// host or custom domain, as multipart form data with an optional avatar. Its own file, with
// the database, R2, Turnstile and rate limiter passed in, so it is tested without Workers.
//
// The same order as an idea (lib/idea-submit.ts), cheapest refusal first: host, same
// origin, rate limit, body size, fields, the avatar's type (from its bytes, metadata
// removed), Turnstile, honeypot (a filled one is answered as success and nothing is
// stored), the form being on. Then the avatar goes to R2 under the new testimonial's id and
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
  save: (
    projectSlug: string,
    id: string,
    fields: SubmitTestimonialFields,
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

  const form = await readForm(request);
  if (form === "too_big")
    return refuse(413, TESTIMONIAL_ERRORS.avatarSize, { avatar: TESTIMONIAL_ERRORS.avatarSize });
  if (form === null) return refuse(400, TESTIMONIAL_ERRORS.badRequest);
  const fields = SubmitTestimonialFields.safeParse(textFields(form));
  const file = form.get("avatar");
  // An empty file input still sends a part, with no name and no bytes: no avatar.
  const bytes =
    file instanceof File && file.size > 0 ? new Uint8Array(await file.arrayBuffer()) : null;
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

  const id = deps.newId();
  const stored = avatar?.ok ? avatar.avatar : null;
  if (stored) await deps.putAvatar(found, id, stored);
  let saved: SaveTestimonialResult;
  try {
    saved = await deps.save(
      projectSlug,
      id,
      fields.data,
      stored ? { contentType: stored.contentType, size: stored.bytes.byteLength } : null,
    );
  } catch (err) {
    if (stored) await deps.removeAvatar(found, id);
    throw err;
  }
  if (stored && !(saved.ok && saved.stored)) await deps.removeAvatar(found, id);
  if (saved.ok) return reply(201, { ok: true });
  return refuse(403, TESTIMONIAL_ERRORS.closed);
}

/** The multipart body within SUBMIT_TESTIMONIAL_BODY_BYTES; anything unreadable is null. */
async function readForm(request: Request): Promise<FormData | "too_big" | null> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("multipart/form-data")) return null;
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > SUBMIT_TESTIMONIAL_BODY_BYTES) return "too_big";
  const bytes = await readCapped(request.body, SUBMIT_TESTIMONIAL_BODY_BYTES);
  if (bytes === "too_big") return bytes;
  try {
    return await new Request("https://form.invalid/", {
      method: "POST",
      headers: { "content-type": type },
      body: bytes,
    }).formData();
  } catch {
    return null;
  }
}

/** The form's text parts by name (the last of a repeated one); files are left out. */
function textFields(form: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of form.entries()) {
    if (typeof value === "string") out[name] = value;
  }
  return out;
}
