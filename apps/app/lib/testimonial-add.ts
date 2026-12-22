import {
  ADD_TESTIMONIAL_ERRORS,
  AddTestimonialFields,
  type AddTestimonialProblems,
  type AddTestimonialResponse,
  type Avatar,
  addTestimonialProblems,
  prepareAvatar,
  SUBMIT_TESTIMONIAL_BODY_BYTES,
  testimonialsFullMessage,
} from "@papertwig/core/testimonial";
import {
  IMPORT_BODY_BYTES,
  IMPORT_ERRORS,
  ImportTestimonialFields,
  type ImportTestimonialsResponse,
  parseTestimonialCsv,
} from "@papertwig/core/testimonial-import";
import {
  ADD_POST_ERRORS,
  type AddPostProblems,
  type AddPostResponse,
  addPostFields,
  addPostProblems,
} from "@papertwig/core/testimonial-post";
import { filePart, readMultipart, textFields } from "@papertwig/core/upload";
import type { AddTestimonialsResult, NewTestimonial } from "@papertwig/db/testimonial";
import type { AddPostResult, NewPost } from "@papertwig/db/testimonial-post";

// The owner's own testimonials (Phase 8 slice 2): one added by hand with an optional photo,
// or a CSV import. Route handlers rather than Server Actions, which are capped at 1 MB:
// a photo with its fields, or a CSV of up to 2 MB. Its own file, with the store and R2
// passed in, so it is tested without Workers; the routes close over the session's
// workspace, user and the project from the address. Neither file nor field is logged.
//
// In order: same origin (only the app's own pages may send), body size, fields and the
// permission tick, then the photo (type by its bytes, metadata removed) or the CSV (every
// row checked). A photo goes to R2 before the row and is removed again if no row is stored.
//
// Slice 6: a social post, the same way with its link. The link is only parsed (core
// postLink), never requested: nothing is fetched from the platform.

export type OwnerTestimonialDeps = {
  /** The app's own origin: another site cannot post through the owner's browser. */
  origin: string;
  newId: () => string;
  putAvatar: (id: string, avatar: Avatar) => Promise<void>;
  removeAvatar: (id: string) => Promise<void>;
  add: (
    rows: NewTestimonial[],
    by: { source: "manual" | "import"; key: string },
  ) => Promise<AddTestimonialsResult>;
};

const reply = <T>(status: number, body: T) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });
const CHECK = "Please check the highlighted fields.";

/** POST /api/projects/<id>/testimonials: one testimonial by hand. */
export async function handleAddTestimonial(
  request: Request,
  deps: OwnerTestimonialDeps,
): Promise<Response> {
  const refuse = (status: number, message: string, problems?: AddTestimonialProblems) =>
    reply<AddTestimonialResponse>(
      status,
      problems ? { ok: false, message, problems } : { ok: false, message },
    );
  if (request.headers.get("origin") !== deps.origin) {
    return refuse(403, ADD_TESTIMONIAL_ERRORS.badRequest);
  }
  const form = await readMultipart(request, SUBMIT_TESTIMONIAL_BODY_BYTES);
  if (form === "too_big") {
    return refuse(413, ADD_TESTIMONIAL_ERRORS.avatarSize, {
      avatar: ADD_TESTIMONIAL_ERRORS.avatarSize,
    });
  }
  if (form === null) return refuse(400, ADD_TESTIMONIAL_ERRORS.badRequest);
  const fields = AddTestimonialFields.safeParse(textFields(form));
  const bytes = await filePart(form, "avatar");
  const avatar = bytes ? prepareAvatar(bytes) : null;
  if (!fields.success || avatar?.ok === false) {
    const problems = fields.success ? {} : addTestimonialProblems(fields.error.issues);
    // prepareAvatar's message speaks to a visitor; the owner is told about "the photo".
    if (avatar?.ok === false) problems.avatar = ADD_TESTIMONIAL_ERRORS[avatar.problem];
    return Object.keys(problems).length > 0
      ? refuse(400, CHECK, problems)
      : refuse(400, ADD_TESTIMONIAL_ERRORS.badRequest);
  }

  const { permission: _, submitKey, ...content } = fields.data;
  const id = deps.newId();
  const stored = avatar?.ok ? avatar.avatar : null;
  if (stored) await deps.putAvatar(id, stored);
  let added: AddTestimonialsResult;
  try {
    const size = stored ? { contentType: stored.contentType, size: stored.bytes.byteLength } : null;
    added = await deps.add([{ ...content, id, avatar: size }], {
      source: "manual",
      key: submitKey,
    });
  } catch (err) {
    if (stored) await deps.removeAvatar(id);
    throw err;
  }
  if (stored && !(added.ok && added.stored > 0)) await deps.removeAvatar(id);
  if (added.ok) return reply<AddTestimonialResponse>(201, { ok: true });
  return refuse(...refusal(added));
}

/** POST /api/projects/<id>/testimonials/import: a CSV of testimonials, all or none. */
export async function handleImportTestimonials(
  request: Request,
  deps: Pick<OwnerTestimonialDeps, "origin" | "newId" | "add">,
): Promise<Response> {
  const refuse = (status: number, message: string, problems?: string[]) =>
    reply<ImportTestimonialsResponse>(
      status,
      problems ? { ok: false, message, problems } : { ok: false, message },
    );
  if (request.headers.get("origin") !== deps.origin) {
    return refuse(403, ADD_TESTIMONIAL_ERRORS.badRequest);
  }
  const form = await readMultipart(request, IMPORT_BODY_BYTES);
  if (form === "too_big") return refuse(413, IMPORT_ERRORS.tooBig);
  if (form === null) return refuse(400, ADD_TESTIMONIAL_ERRORS.badRequest);
  const fields = ImportTestimonialFields.safeParse(textFields(form));
  if (!fields.success) {
    const permission = fields.error.issues.some((i) => i.path[0] === "permission");
    return refuse(
      400,
      permission ? ADD_TESTIMONIAL_ERRORS.permission : ADD_TESTIMONIAL_ERRORS.badRequest,
    );
  }
  const bytes = await filePart(form, "file");
  if (!bytes) return refuse(400, IMPORT_ERRORS.file);
  const parsed = parseTestimonialCsv(bytes);
  if (!parsed.ok) return refuse(400, parsed.message, parsed.problems);

  const rows = parsed.rows.map((r) => ({ ...r, id: deps.newId(), avatar: null }));
  const added = await deps.add(rows, { source: "import", key: fields.data.importKey });
  // A repeat stores nothing new, but every row of the file is in: say so.
  if (added.ok) return reply<ImportTestimonialsResponse>(201, { ok: true, stored: rows.length });
  return refuse(...refusal(added));
}

function refusal(added: Exclude<AddTestimonialsResult, { ok: true }>): [number, string] {
  switch (added.error) {
    case "not_found":
      return [404, ADD_TESTIMONIAL_ERRORS.notFound];
    case "locked":
      return [403, ADD_TESTIMONIAL_ERRORS.locked];
    case "full":
      return [403, testimonialsFullMessage(added.limit, added.room)];
  }
}

export type AddPostDeps = Pick<
  OwnerTestimonialDeps,
  "origin" | "newId" | "putAvatar" | "removeAvatar"
> & {
  now: () => Date;
  add: (post: NewPost, key: string) => Promise<AddPostResult>;
};

/** POST /api/projects/<id>/testimonials/post: a social post, with an optional photo. */
export async function handleAddPost(request: Request, deps: AddPostDeps): Promise<Response> {
  const refuse = (status: number, message: string, problems?: AddPostProblems) =>
    reply<AddPostResponse>(
      status,
      problems ? { ok: false, message, problems } : { ok: false, message },
    );
  if (request.headers.get("origin") !== deps.origin) {
    return refuse(403, ADD_TESTIMONIAL_ERRORS.badRequest);
  }
  const form = await readMultipart(request, SUBMIT_TESTIMONIAL_BODY_BYTES);
  if (form === "too_big") {
    return refuse(413, ADD_TESTIMONIAL_ERRORS.avatarSize, {
      avatar: ADD_TESTIMONIAL_ERRORS.avatarSize,
    });
  }
  if (form === null) return refuse(400, ADD_TESTIMONIAL_ERRORS.badRequest);
  const fields = addPostFields(deps.now()).safeParse(textFields(form));
  const bytes = await filePart(form, "avatar");
  const avatar = bytes ? prepareAvatar(bytes) : null;
  if (!fields.success || avatar?.ok === false) {
    const problems = fields.success ? {} : addPostProblems(fields.error.issues);
    if (avatar?.ok === false) problems.avatar = ADD_TESTIMONIAL_ERRORS[avatar.problem];
    return Object.keys(problems).length > 0
      ? refuse(400, CHECK, problems)
      : refuse(400, ADD_TESTIMONIAL_ERRORS.badRequest);
  }

  const { link, text, name, handle, postedOn, submitKey } = fields.data;
  const id = deps.newId();
  const stored = avatar?.ok ? avatar.avatar : null;
  if (stored) await deps.putAvatar(id, stored);
  let added: AddPostResult;
  try {
    const size = stored ? { contentType: stored.contentType, size: stored.bytes.byteLength } : null;
    added = await deps.add({ ...link, id, text, name, handle, postedOn, avatar: size }, submitKey);
  } catch (err) {
    if (stored) await deps.removeAvatar(id);
    throw err;
  }
  if (stored && !(added.ok && added.stored)) await deps.removeAvatar(id);
  if (added.ok) return reply<AddPostResponse>(201, { ok: true });
  switch (added.error) {
    case "duplicate":
      return refuse(409, ADD_POST_ERRORS.duplicate, { link: ADD_POST_ERRORS.duplicate });
    case "full":
      return refuse(...refusal({ ...added, room: 0 }));
    default:
      return refuse(...refusal({ ok: false, error: added.error }));
  }
}
