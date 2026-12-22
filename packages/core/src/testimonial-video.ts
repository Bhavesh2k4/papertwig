import { z } from "zod";

// A testimonial's optional video (Phase 8 slice 8): a YouTube or Loom link, given on the
// collection form or by the owner adding one by hand. The link is only parsed here, never
// requested, and only its provider and id are kept: every address shown or framed is built
// from those below, so a stored value cannot point anywhere else. A wall shows a panel and
// loads the provider's player only when a visitor presses play.

export const VIDEO_PROVIDERS = ["youtube", "loom"] as const;
export type VideoProvider = (typeof VIDEO_PROVIDERS)[number];

export const VIDEO_PROVIDER_NAMES: Record<VideoProvider, string> = {
  youtube: "YouTube",
  loom: "Loom",
};

/** Each provider's video id, also the database's check (schema/testimonial.ts). */
export const VIDEO_ID_PATTERNS: Record<VideoProvider, string> = {
  youtube: "^[A-Za-z0-9_-]{11}$",
  loom: "^[0-9a-f]{32}$",
};

export type Video = { provider: VideoProvider; id: string };

const LINK_INPUT_MAX = 2000;

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);
const LOOM_HOSTS = new Set(["loom.com", "www.loom.com"]);

/** `/shorts/<id>`, `/embed/<id>` or `/live/<id>`, with or without a trailing slash. */
const YOUTUBE_PATH = /^\/(?:shorts|embed|live)\/([^/]+)\/?$/;
/** `/share/<id>` or `/embed/<id>`; a share link may put the title before the id. */
const LOOM_PATH = /^\/(?:share|embed)\/(?:[^/]*-)?([0-9a-fA-F]{32})\/?$/;

const valid = (provider: VideoProvider, id: string | null | undefined): Video | null =>
  id && new RegExp(VIDEO_ID_PATTERNS[provider]).test(id) ? { provider, id } : null;

/**
 * The video a link names, or null: https, no user, password or port, on YouTube's or
 * Loom's own hosts, and a single video (a watch, short, live or embed page, a `youtu.be`
 * link, or a Loom share or embed page). Playlists, channels and other sites are refused;
 * a start time and tracking are dropped.
 */
export function videoLink(raw: string): Video | null {
  const text = raw.trim();
  if (text.length > LINK_INPUT_MAX || !URL.canParse(text)) return null;
  const url = new URL(text);
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const host = url.hostname;
  if (host === "youtu.be") return valid("youtube", /^\/([^/]+)\/?$/.exec(url.pathname)?.[1]);
  if (YOUTUBE_HOSTS.has(host)) {
    if (url.pathname === "/watch" && !host.includes("nocookie")) {
      return valid("youtube", url.searchParams.get("v"));
    }
    return valid("youtube", YOUTUBE_PATH.exec(url.pathname)?.[1]);
  }
  if (LOOM_HOSTS.has(host)) {
    return valid("loom", LOOM_PATH.exec(url.pathname)?.[1]?.toLowerCase());
  }
  return null;
}

/** A stored provider and id (both or neither, a database check) as a video. */
export function videoOf(provider: VideoProvider | null, id: string | null): Video | null {
  return provider && id ? { provider, id } : null;
}

/** The video's own page, for a link beside the player. */
export function videoPageUrl(video: Video): string {
  return video.provider === "youtube"
    ? `https://www.youtube.com/watch?v=${video.id}`
    : `https://www.loom.com/share/${video.id}`;
}

/**
 * The player, framed once the visitor presses play, so it starts at once. YouTube's
 * privacy-enhanced host sets no cookies until the video plays.
 */
export function videoPlayerUrl(video: Video): string {
  return video.provider === "youtube"
    ? `https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1`
    : `https://www.loom.com/embed/${video.id}?autoplay=1`;
}

/** An optional video link field: empty is none; anything else must be a video. */
export const videoField = (message: string) =>
  z
    .string(message)
    .default("")
    .transform((value, ctx): Video | null => {
      if (value.trim() === "") return null;
      const video = videoLink(value);
      if (!video) ctx.addIssue({ code: "custom", message });
      return video ?? z.NEVER;
    });
