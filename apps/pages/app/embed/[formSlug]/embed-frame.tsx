"use client";

import { closeMessage, heightMessage } from "@papertwig/widget/messages";
import { useEffect } from "react";

// Tells the embed loader on the host page how tall the form is, whenever that changes, and
// asks a popup to close on Escape (Phase 5 slice 1). The messages say nothing about the
// visitor, so they go to any parent; the loader checks who sent them. Nothing is received.
export function EmbedFrame() {
  useEffect(() => {
    if (window.parent === window) return;
    const send = (message: unknown) => window.parent.postMessage(message, "*");
    const body = document.body;
    const resize = new ResizeObserver(() =>
      send(heightMessage(body.getBoundingClientRect().height)),
    );
    resize.observe(body);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) send(closeMessage());
    };
    document.addEventListener("keydown", onKey);
    return () => {
      resize.disconnect();
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  return null;
}
