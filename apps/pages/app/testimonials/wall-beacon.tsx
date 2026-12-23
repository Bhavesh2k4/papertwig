"use client";

import { useEffect, useRef } from "react";

/**
 * Counts one view of an open wall (Phase 8 exit gate): this host's /api/events, as a form's
 * page does (public-form.tsx). Sent once in the background, never waited on or retried; a
 * blocked or failed request is simply not counted. Renders nothing.
 */
export function WallBeacon({ wallSlug }: { wallSlug: string }) {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    try {
      fetch("/api/events", {
        method: "POST",
        keepalive: true,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ wall: wallSlug, kind: "view" }),
      }).catch(() => {});
    } catch {
      // A browser without fetch or keepalive: not counted.
    }
  }, [wallSlug]);
  return null;
}
