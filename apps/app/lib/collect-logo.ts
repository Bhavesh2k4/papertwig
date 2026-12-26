import { hasFeature, type PlanKey } from "@papertwig/core/plans";
import {
  type Avatar,
  prepareAvatar,
  SUBMIT_TESTIMONIAL_BODY_BYTES,
} from "@papertwig/core/testimonial";
import {
  COLLECT_ERRORS,
  type CollectLogo,
  type CollectLogoResponse,
} from "@papertwig/core/testimonial-collect";
import { filePart, readMultipart } from "@papertwig/core/upload";

// The logo on a project's testimonial page (Phase 10): a PNG, JPEG or WebP up to 1 MB, its
// type decided by its bytes and its metadata removed, as a testimonial's photo. A route
// rather than a Server Action, which is capped at 1 MB. Its own file, with the store and R2
// passed in, so it is tested without Workers. The file goes to R2 before the row, and
// whichever of the old and new one is no longer used is deleted.

type Problem = "invalid" | "logoPlan" | "logoSize" | "logoType" | "notFound";

export type CollectLogoDeps = {
  /** The app's own origin: another site cannot post through the owner's browser. */
  origin: string;
  plan: PlanKey;
  /** What to say, when it is a picture for something else (the feedback board's page). */
  errors?: Record<Problem, string>;
  newId: () => string;
  put: (id: string, file: Avatar) => Promise<void>;
  remove: (id: string) => Promise<void>;
  save: (logo: CollectLogo | null) => Promise<{ ok: true; old: string | null } | { ok: false }>;
};

const reply = (status: number, body: CollectLogoResponse) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });
const refuse = (status: number, message: string) => reply(status, { ok: false, message });

/** POST /api/projects/<id>/testimonials/logo: a new logo in place of the old one. */
export async function handleSetCollectLogo(
  request: Request,
  deps: CollectLogoDeps,
): Promise<Response> {
  const errors = deps.errors ?? COLLECT_ERRORS;
  if (request.headers.get("origin") !== deps.origin) return refuse(403, errors.invalid);
  if (!hasFeature(deps.plan, "logo")) return refuse(403, errors.logoPlan);
  const form = await readMultipart(request, SUBMIT_TESTIMONIAL_BODY_BYTES);
  if (form === "too_big") return refuse(413, errors.logoSize);
  const bytes = form && (await filePart(form, "file"));
  if (!bytes) return refuse(400, errors.invalid);
  const file = prepareAvatar(bytes);
  if (!file.ok) {
    return refuse(400, file.problem === "avatarSize" ? errors.logoSize : errors.logoType);
  }
  const id = deps.newId();
  await deps.put(id, file.avatar);
  let saved: Awaited<ReturnType<CollectLogoDeps["save"]>>;
  try {
    saved = await deps.save({ id, type: file.avatar.contentType });
  } catch (err) {
    await deps.remove(id);
    throw err;
  }
  if (!saved.ok) {
    await deps.remove(id);
    return refuse(404, errors.notFound);
  }
  if (saved.old) await deps.remove(saved.old);
  return reply(201, { ok: true, id });
}

/** DELETE, on any plan: one that lapsed can still take its logo off. */
export async function handleRemoveCollectLogo(
  request: Request,
  deps: Pick<CollectLogoDeps, "origin" | "remove" | "save">,
): Promise<Response> {
  if (request.headers.get("origin") !== deps.origin) return refuse(403, COLLECT_ERRORS.invalid);
  const saved = await deps.save(null);
  if (!saved.ok) return refuse(404, COLLECT_ERRORS.notFound);
  if (saved.old) await deps.remove(saved.old);
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
}
