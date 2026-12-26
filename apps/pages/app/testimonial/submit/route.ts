import { readInviteLink } from "@papertwig/core/testimonial-invite";
import { verifyTurnstile } from "@papertwig/core/turnstile";
import { isEmailConfirmed } from "@papertwig/db/email-code";
import { invitedCustomer } from "@papertwig/db/public-invite";
import {
  collectionOfSlug,
  newTestimonialId,
  saveTestimonial,
} from "@papertwig/db/public-testimonial";
import { avatarKey, deleteFiles, putFile } from "@papertwig/platform/files";
import {
  allowSubmit,
  nudgePurchases,
  pagesSite,
  turnstileSecret,
  uploads,
  voterKey,
  withPagesDb,
} from "@/lib/server.ts";
import { handleTestimonialSubmit } from "@/lib/testimonial-submit.ts";

// POST /testimonial/submit: a visitor's testimonial for the project's collection form
// (Phase 8 slice 1). Checks and order in lib/testimonial-submit.ts. The database opens only
// for the lookup and the store; the avatar goes to R2 between them.
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  const secret = turnstileSecret();
  const key = (f: { workspaceId: string; projectId: string }, id: string) =>
    avatarKey(f.workspaceId, f.projectId, id);
  return handleTestimonialSubmit(request, {
    site: pagesSite(),
    allow: allowSubmit,
    verify: (token, remoteIp, hostname) => verifyTurnstile({ secret, token, remoteIp, hostname }),
    find: (slug) => withPagesDb((db) => collectionOfSlug(db, slug)),
    newId: newTestimonialId,
    putAvatar: (found, id, avatar) =>
      putFile(uploads(), key(found, id), avatar.bytes, avatar.contentType),
    isConfirmed: ({ workspaceId, projectId }, id, email) =>
      withPagesDb((db) =>
        isEmailConfirmed(db, workspaceId, { place: { projectId }, id, email, now: new Date() }),
      ),
    invited: async (slug, id, token) => {
      const signed = await readInviteLink(await voterKey(), "reply", id, token);
      return signed ? withPagesDb((db) => invitedCustomer(db, slug, signed)) : null;
    },
    nudgePurchases,
    removeAvatar: (found, id) => deleteFiles(uploads(), [key(found, id)]),
    save: (slug, id, fields, avatar) =>
      withPagesDb((db) => saveTestimonial(db, slug, id, fields, avatar)),
  });
}
