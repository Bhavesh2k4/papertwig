import { type BlueskyFetch, readBlueskyPhoto, readBlueskyPost } from "@papertwig/core/bluesky-post";
import { type Avatar, prepareAvatar } from "@papertwig/core/testimonial";
import {
  type ReadPost,
  ReadPostInput,
  type ReadPostProblem,
  type ReadPostResponse,
} from "@papertwig/core/testimonial-post";

// A Bluesky post read for the owner (Phase 10): once to show it before it is added, and
// again when it is, so what is stored is always Bluesky's answer and never the browser's
// (testimonial-add.ts). The photo is checked like an uploaded one; without a usable one the
// initials show. Neither the link nor the words are logged.

export type ReadPostDeps = { origin: string; now: () => Date; fetch: BlueskyFetch };

const reply = (status: number, body: ReadPostResponse) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

export async function readPostAndPhoto(
  deps: Pick<ReadPostDeps, "now" | "fetch">,
  url: string,
): Promise<
  { ok: true; post: ReadPost; avatar: Avatar | null } | { ok: false; problem: ReadPostProblem }
> {
  const read = await readBlueskyPost(deps.fetch, url, deps.now());
  if (!read.ok) return read;
  const bytes = read.post.photo ? await readBlueskyPhoto(deps.fetch, read.post.photo) : null;
  const photo = bytes ? prepareAvatar(bytes) : null;
  return { ...read, avatar: photo?.ok ? photo.avatar : null };
}

export async function handleReadPost(request: Request, deps: ReadPostDeps): Promise<Response> {
  if (request.headers.get("origin") !== deps.origin) {
    return reply(403, { ok: false, problem: "unavailable" });
  }
  const input = ReadPostInput.safeParse(await request.json().catch(() => null));
  if (!input.success) return reply(400, { ok: false, problem: "not_found" });
  const read = await readPostAndPhoto(deps, input.data.link);
  if (!read.ok) return reply(200, read);
  const { text, name, handle, postedOn } = read.post;
  // Within the answer, so the owner's browser asks Bluesky for nothing.
  const photo = read.avatar && dataUrl(read.avatar);
  return reply(200, { ok: true, post: { text, name, handle, postedOn, photo } });
}

function dataUrl({ bytes, contentType }: Avatar): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `data:${contentType};base64,${btoa(binary)}`;
}
