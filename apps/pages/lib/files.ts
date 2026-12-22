import type { ServedAvatar } from "@papertwig/db/public-testimonial";
import type { ServedFile } from "@papertwig/db/public-upload";
import { type HostSite, projectOfHost } from "./host.ts";

// Serves a stored file from the pages domain (Phase 3 slice 6; ARCHITECTURE.md, Upload).
// Its own file, with database, storage and link check passed in, so it is tested without
// Workers.
//
// - A picture-choice image is public on its own project's host: forms show it to anyone.
// - A visitor's file opens only with a short-lived link the app Worker signed after
//   checking the owner, and is always a download.
// Either way the file must belong to a form of the host's project, and it is sent with
// headers that stop a browser from running it as a page: nosniff, a sandboxing CSP and the
// type its bytes were found to be. A picture may also be read by the app's own pages
// (CORS, APP_URL only), so the builder can draw a QR code's logo into a PNG (Phase 5
// slice 5); a visitor's file never.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type FileDeps = {
  site: HostSite;
  /** The app's origin (APP_URL), allowed to read pictures; null when it is not set. */
  appOrigin: string | null;
  find: (projectSlug: string, uploadId: string) => Promise<ServedFile | null>;
  checkLink: (
    uploadId: string,
    query: { expires: string | null; sig: string | null },
  ) => Promise<boolean>;
  get: (file: ServedFile) => Promise<{ body: ReadableStream; size: number } | null>;
};

const text = (status: number, body: string) =>
  new Response(body, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });

export async function handleFile(
  request: Request,
  uploadId: string,
  deps: FileDeps,
): Promise<Response> {
  const host = request.headers.get("host");
  const projectSlug = host ? await projectOfHost(deps.site, host) : null;
  if (!projectSlug || !UUID.test(uploadId)) return text(404, "File not found.");
  const file = await deps.find(projectSlug, uploadId);
  if (!file) return text(404, "File not found.");

  const isPicture = file.purpose === "picture";
  if (!isPicture) {
    const url = new URL(request.url);
    const query = { expires: url.searchParams.get("expires"), sig: url.searchParams.get("sig") };
    if (!(await deps.checkLink(file.id, query))) {
      return text(403, "This link has expired. Open the file again from your dashboard.");
    }
  }
  const stored = await deps.get(file);
  if (!stored) return text(404, "File not found.");

  // One fixed origin, the same on every response, so shared caches need no Vary.
  const cors: Record<string, string> =
    isPicture && deps.appOrigin ? { "access-control-allow-origin": deps.appOrigin } : {};
  return new Response(stored.body, {
    headers: {
      ...cors,
      ...SAFE_FILE_HEADERS,
      "content-type": file.contentType,
      "content-length": String(stored.size),
      "content-disposition": contentDisposition(isPicture ? "inline" : "attachment", file.name),
      // Pictures show in forms and in the dashboard's preview (another site); a visitor's
      // file is only ever opened here, by the owner, and never kept in a shared cache.
      "cross-origin-resource-policy": isPicture ? "cross-origin" : "same-origin",
      "cache-control": isPicture ? "public, max-age=3600" : "private, no-store",
    },
  });
}

/** Stop a browser from running a stored file as a page, whatever is in it. */
const SAFE_FILE_HEADERS = {
  "x-content-type-options": "nosniff",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'; sandbox",
  "referrer-policy": "no-referrer",
} as const;

export type AvatarDeps = {
  site: HostSite;
  find: (projectSlug: string, testimonialId: string) => Promise<ServedAvatar | null>;
  checkLink: FileDeps["checkLink"];
  get: (avatar: ServedAvatar) => Promise<{ body: ReadableStream; size: number } | null>;
};

/**
 * A testimonial's avatar (Phase 8 slice 1): only with a short-lived link the app Worker
 * signed after checking the owner, as a visitor's file, while no testimonial is public
 * (slice 3). Shown inline, as an image in the dashboard (another site), never cached.
 */
export async function handleAvatar(
  request: Request,
  testimonialId: string,
  deps: AvatarDeps,
): Promise<Response> {
  const host = request.headers.get("host");
  const projectSlug = host ? await projectOfHost(deps.site, host) : null;
  if (!projectSlug || !UUID.test(testimonialId)) return text(404, "File not found.");
  const avatar = await deps.find(projectSlug, testimonialId);
  if (!avatar) return text(404, "File not found.");
  const url = new URL(request.url);
  const query = { expires: url.searchParams.get("expires"), sig: url.searchParams.get("sig") };
  if (!(await deps.checkLink(avatar.id, query))) {
    return text(403, "This link has expired. Open it again from your dashboard.");
  }
  const stored = await deps.get(avatar);
  if (!stored) return text(404, "File not found.");
  const ext = avatar.contentType.split("/")[1] ?? "img";
  return new Response(stored.body, {
    headers: {
      ...SAFE_FILE_HEADERS,
      "content-type": avatar.contentType,
      "content-length": String(stored.size),
      "content-disposition": contentDisposition("inline", `avatar.${ext === "jpeg" ? "jpg" : ext}`),
      "cross-origin-resource-policy": "cross-origin",
      "cache-control": "private, no-store",
    },
  });
}

export type PublicAvatarDeps = Pick<AvatarDeps, "site" | "get"> & {
  /** Only an approved testimonial of the host's project (db findPublicAvatar). */
  find: AvatarDeps["find"];
};

/** An hour: rejecting a testimonial stops new loads; a copy already cached lasts this long. */
export const PUBLIC_AVATAR_MAX_AGE = 3600;

/**
 * An approved testimonial's photo on a wall (Phase 8 slice 7): public, with no link to
 * check, since the wall shows it to anyone. Any other status, or a testimonial of another
 * project, is not found. Cached publicly for an hour; framed by no page (its own policy).
 */
export async function handlePublicAvatar(
  request: Request,
  testimonialId: string,
  deps: PublicAvatarDeps,
): Promise<Response> {
  const host = request.headers.get("host");
  const projectSlug = host ? await projectOfHost(deps.site, host) : null;
  if (!projectSlug || !UUID.test(testimonialId)) return text(404, "File not found.");
  const avatar = await deps.find(projectSlug, testimonialId);
  if (!avatar) return text(404, "File not found.");
  const stored = await deps.get(avatar);
  if (!stored) return text(404, "File not found.");
  return new Response(stored.body, {
    headers: {
      ...SAFE_FILE_HEADERS,
      "content-type": avatar.contentType,
      "content-length": String(stored.size),
      "cross-origin-resource-policy": "cross-origin",
      "cache-control": `public, max-age=${PUBLIC_AVATAR_MAX_AGE}`,
    },
  });
}

/** RFC 6266 with an ASCII fallback and the full name in RFC 5987 encoding. */
export function contentDisposition(type: "inline" | "attachment", name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
