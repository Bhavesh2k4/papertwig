import type { FormDefinition } from "@papertwig/core";
import { cookieHeader, readCookie } from "@papertwig/core/form-access";
import {
  EVENTS_BODY_BYTES,
  type EventDataPoint,
  eventDataPoints,
  FormEventBody,
  wallViewPoint,
} from "@papertwig/core/form-events";
import { FORM_SLUG_MAX, SLUG_PATTERN } from "@papertwig/core/project-rules";
import {
  checkSelfLink,
  isSelfCookie,
  SELF_COOKIE,
  selfCookieValue,
} from "@papertwig/core/self-visit";
import { WALL_SLUG_MAX, wallPath } from "@papertwig/core/testimonial-wall";
import { readCapped } from "@papertwig/core/upload";
import { type HostSite, projectOfHost } from "./host.ts";

// Form analytics on the pages Worker (Phase 5 slice 7; core form-events.ts). Its own file,
// with the database, Analytics Engine and rate limiter passed in, so it is tested without
// Workers.
//
// POST /api/events: the form's page reports a view, a start, or questions seen or passed.
// The workspace and form come from the host and the live form, never from the body; a
// question id the live version does not have is dropped. The reply is always an empty 204,
// so a refused event looks like a counted one and the page never waits on it.
//
// A wall's page (Phase 8 exit gate) reports a view only. The wall comes from the host and
// its KV copy (no database), and a locked wall counts nothing.
//
// GET /api/self: the app's signed "open the live page" link. A valid link sets a cookie on
// this host for the form's (or wall's) workspace, and events from that browser are not
// counted. Valid or not, it then sends the browser to the page, so the signature leaves the
// address bar.

export type LiveTarget = { workspaceId: string; formId: string; definition: FormDefinition };

/** An open wall at this host, from its copy; null when missing or locked. */
export type WallTarget = { workspaceId: string; wallId: string };

export type EventsDeps = {
  site: HostSite;
  /** False when this visitor has sent too many events in the last minute. */
  allow: (key: string) => Promise<boolean>;
  findLive: (projectSlug: string, formSlug: string) => Promise<LiveTarget | null>;
  findWall: (host: string, wallSlug: string) => Promise<WallTarget | null>;
  /** The key for the owner's cookie, or null when it is not set (every visit counts). */
  key: () => Promise<CryptoKey | null>;
  /** Never throws (lib/server.ts writeEvents). */
  write: (points: EventDataPoint[]) => void;
};

const counted = () => new Response(null, { status: 204, headers: { "cache-control": "no-store" } });

export async function handleEvents(request: Request, deps: EventsDeps): Promise<Response> {
  const host = request.headers.get("host");
  const projectSlug = host ? await projectOfHost(deps.site, host) : null;
  if (!host || !projectSlug) return counted();
  // Only the form's own page (hosted or embedded, both on this host) reports events.
  if (request.headers.get("origin") !== `${deps.site.protocol}//${host}`) return counted();
  const ip = request.headers.get("cf-connecting-ip") ?? "local";
  if (!(await deps.allow(`events:${ip}`))) return counted();
  const input = FormEventBody.safeParse(await readJson(request));
  if (!input.success) return counted();

  if ("wall" in input.data) {
    const wall = await deps.findWall(host, input.data.wall);
    if (!wall || (await isOwnVisit(request, wall.workspaceId, deps))) return counted();
    deps.write([wallViewPoint(wall.workspaceId, wall.wallId)]);
    return counted();
  }
  const target = await deps.findLive(projectSlug, input.data.form);
  if (!target) return counted();
  if (await isOwnVisit(request, target.workspaceId, deps)) return counted();

  let questions: string[] = [];
  if ("questions" in input.data) {
    const live = new Set(target.definition.questions.map((q) => q.id));
    questions = [...new Set(input.data.questions)].filter((id) => live.has(id));
    if (questions.length === 0) return counted();
  }
  deps.write(eventDataPoints(target.workspaceId, target.formId, input.data.kind, questions));
  return counted();
}

/** True when this browser has the owner's cookie for this workspace (and the key is set). */
export async function isOwnVisit(
  request: Request,
  workspaceId: string,
  deps: Pick<EventsDeps, "key">,
): Promise<boolean> {
  const value = readCookie(request.headers.get("cookie"), SELF_COOKIE);
  if (!value) return false;
  const key = await deps.key();
  return key ? isSelfCookie(key, workspaceId, value) : false;
}

export type SelfDeps = Pick<EventsDeps, "site" | "findLive" | "findWall" | "key"> & {
  now: () => Date;
};

export async function handleSelf(request: Request, deps: SelfDeps): Promise<Response> {
  const host = request.headers.get("host");
  const projectSlug = host ? await projectOfHost(deps.site, host) : null;
  const url = new URL(request.url);
  const form = url.searchParams.get("form");
  const wall = url.searchParams.get("wall");
  const slug = form ?? wall ?? "";
  const max = form === null ? WALL_SLUG_MAX : FORM_SLUG_MAX;
  if (!host || !projectSlug || slug.length > max || !SLUG_PATTERN.test(slug)) {
    return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  }
  // A path on this host only: never a redirect to anywhere the query names.
  const reply = new Response(null, {
    status: 303,
    headers: {
      location: form === null ? wallPath(slug) : `/${slug}`,
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
    },
  });
  const find = form === null ? deps.findWall(host, slug) : deps.findLive(projectSlug, slug);
  const [target, key] = await Promise.all([find, deps.key()]);
  if (!target || !key) return reply;
  const query = { expires: url.searchParams.get("expires"), sig: url.searchParams.get("sig") };
  if (!(await checkSelfLink(key, target.workspaceId, query, deps.now()))) return reply;
  const value = await selfCookieValue(key, target.workspaceId);
  reply.headers.append(
    "set-cookie",
    cookieHeader(SELF_COOKIE, value, deps.site.protocol === "https:"),
  );
  return reply;
}

/** The JSON body within EVENTS_BODY_BYTES; anything else is null (and refused). */
async function readJson(request: Request): Promise<unknown> {
  if (Number(request.headers.get("content-length") ?? 0) > EVENTS_BODY_BYTES) return null;
  const bytes = await readCapped(request.body, EVENTS_BODY_BYTES);
  if (bytes === "too_big") return null;
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
}
