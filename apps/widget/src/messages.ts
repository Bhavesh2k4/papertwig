// The only messages between an embedded form (apps/pages /embed/<form>) and the loader on
// the host page (Phase 5 slice 1). The form sends its height and, on Escape, asks a popup to
// close; neither carries anything about the visitor, so they go to any parent ("*"). The
// loader trusts a message only from its own iframe, on the pages origin, in this shape.
// The form listens to no messages at all.

export const MAX_HEIGHT = 20_000;

export type EmbedMessage =
  | { papertwig: 1; type: "height"; height: number }
  | { papertwig: 1; type: "close" };

/** Anything taller than the loader allows scrolls inside its frame. */
export const heightMessage = (height: number): EmbedMessage => ({
  papertwig: 1,
  type: "height",
  height: Math.min(Math.ceil(height), MAX_HEIGHT),
});

export const closeMessage = (): EmbedMessage => ({ papertwig: 1, type: "close" });

/** The message's data if it has exactly the right shape, else null. */
export function parseMessage(data: unknown): EmbedMessage | null {
  if (typeof data !== "object" || data === null) return null;
  const m = data as Record<string, unknown>;
  if (m.papertwig !== 1) return null;
  if (m.type === "close") return closeMessage();
  if (
    m.type === "height" &&
    typeof m.height === "number" &&
    Number.isFinite(m.height) &&
    m.height >= 0 &&
    m.height <= MAX_HEIGHT
  ) {
    return heightMessage(m.height);
  }
  return null;
}

type Received = { origin: string; source: unknown; data: unknown };

/**
 * A message the loader may act on: sent by `frame` (not by the host page or another frame),
 * from the pages `origin`, in a known shape.
 */
export function fromFrame(
  event: Received,
  origin: string,
  frame: { contentWindow: unknown },
): EmbedMessage | null {
  if (event.origin !== origin) return null;
  if (event.source === null || event.source !== frame.contentWindow) return null;
  return parseMessage(event.data);
}
