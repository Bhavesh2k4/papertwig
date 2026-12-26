import type { WallSnapshot } from "@papertwig/core/testimonial-wall";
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

export type CollectLogoDeps = {
  site: HostSite;
  appOrigin: string | null;
  find: (
    projectSlug: string,
    logoId: string,
  ) => Promise<{ workspaceId: string; projectId: string; contentType: string } | null>;
  /** The logo in R2 (platform avatarKey: the project's testimonials' files). */
  get: (
    workspaceId: string,
    projectId: string,
    logoId: string,
  ) => Promise<{ body: ReadableStream; size: number } | null>;
};

/**
 * The logo of a project's testimonial page (Phase 10): public on its own host, as a form's
 * pictures are, and shown in the dashboard's preview too.
 */
export async function handleCollectLogo(
  request: Request,
  logoId: string,
  deps: CollectLogoDeps,
): Promise<Response> {
  const host = request.headers.get("host");
  const projectSlug = host ? await projectOfHost(deps.site, host) : null;
  if (!projectSlug || !UUID.test(logoId)) return text(404, "File not found.");
  const logo = await deps.find(projectSlug, logoId);
  const stored = logo ? await deps.get(logo.workspaceId, logo.projectId, logoId) : null;
  if (!logo || !stored) return text(404, "File not found.");
  const cors: Record<string, string> = deps.appOrigin
    ? { "access-control-allow-origin": deps.appOrigin }
    : {};
  return new Response(stored.body, {
    headers: {
      ...cors,
      ...SAFE_FILE_HEADERS,
      "content-type": logo.contentType,
      "content-length": String(stored.size),
      "cross-origin-resource-policy": "cross-origin",
      "cache-control": "public, max-age=3600",
    },
  });
}

export type WallPhotoDeps = {
  /** The wall's copy at this host and slug (lib/wall-source.ts), or null. */
  wall: (host: string | null, wallSlug: string) => Promise<WallSnapshot | null>;
  /** The photo in R2 (platform avatarKey). */
  get: (
    workspaceId: string,
    projectId: string,
    testimonialId: string,
  ) => Promise<{ body: ReadableStream; size: number } | null>;
};

/**
 * Five minutes (Phase 8 exit gate): unapproving or deleting a testimonial rebuilds its
 * walls, so its photo stops being served within about a minute; a browser that has it
 * keeps it no longer than this.
 */
export const WALL_PHOTO_MAX_AGE = 300;

/**
 * A testimonial's photo as a wall shows it (Phase 8 slice 7; since the exit gate read from
 * the wall's copy, not Postgres): public, with no link to check, served only while the
 * wall is open and the card is on it with a photo. Anything else is not found. Its type is
 * the one found from its bytes when it was stored; framed by no page (its own policy).
 */
export async function handleWallPhoto(
  request: Request,
  wallSlug: string,
  testimonialId: string,
  deps: WallPhotoDeps,
): Promise<Response> {
  if (!UUID.test(testimonialId)) return text(404, "File not found.");
  const wall = await deps.wall(request.headers.get("host"), wallSlug);
  const card = wall?.state === "open" ? wall.cards.find((c) => c.id === testimonialId) : null;
  if (!wall || !card?.avatar) return text(404, "File not found.");
  const stored = await deps.get(wall.workspaceId, wall.projectId, card.id);
  if (!stored) return text(404, "File not found.");
  return new Response(stored.body, {
    headers: {
      ...SAFE_FILE_HEADERS,
      "content-type": card.avatar,
      "content-length": String(stored.size),
      "cross-origin-resource-policy": "cross-origin",
      "cache-control": `public, max-age=${WALL_PHOTO_MAX_AGE}`,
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
