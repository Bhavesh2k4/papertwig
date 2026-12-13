"use client";

import { useEffect, useRef } from "react";

// Sends the confirm form it sits in as soon as the page runs in a browser (owner,
// 2026-12-13): opening the emailed link is enough. Once only. A mail scanner that fetches
// the link without running the page confirms nobody; without JavaScript the button stays.
export function AutoConfirm() {
  const ref = useRef<HTMLSpanElement>(null);
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    ref.current?.closest("form")?.requestSubmit();
  }, []);
  return <span ref={ref} hidden />;
}
