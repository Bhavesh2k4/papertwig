"use client";

import { nextLinkAt, readSentLinks, type SentLink } from "@papertwig/core/sign-in-links";
import { useCallback, useEffect, useState } from "react";

/** localStorage key: a link opens in a new tab, so a failed one still finds its address. */
const KEY = "papertwig:sign-in-links";

function stored(): SentLink[] {
  try {
    const sent = readSentLinks(localStorage.getItem(KEY), Date.now());
    if (sent.length === 0) localStorage.removeItem(KEY);
    return sent;
  } catch {
    return []; // Storage can be off; the page then only knows what this tab sent.
  }
}

/** Seconds until this address may get another link; 0 means now. */
const secondsLeft = (until: number) => Math.max(0, Math.ceil((until - Date.now()) / 1000));

// The links this browser asked for in the last hour: whom to resend to, what to fill in
// after a failed link, and how long to wait (core sign-in-links).
export function useSentLinks() {
  const [sent, setSent] = useState<SentLink[]>([]);
  const [until, setUntil] = useState(0);
  const [countdown, setCountdown] = useState(0);

  // From the clock, not by counting ticks: a tab in the background ticks late.
  useEffect(() => {
    setCountdown(secondsLeft(until));
    if (secondsLeft(until) === 0) return;
    const id = setInterval(() => {
      const left = secondsLeft(until);
      setCountdown(left);
      if (left === 0) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [until]);

  /** The address of the newest link, with its wait running again (after a reload). */
  const restore = useCallback((): string | null => {
    const links = stored();
    const last = links.at(-1)?.email ?? null;
    setSent(links);
    if (last) setUntil(nextLinkAt(links, last));
    return last;
  }, []);

  /** Notes a link just sent and starts its wait. */
  const record = useCallback(
    (email: string) => {
      const known = stored();
      const links = [...(known.length > 0 ? known : sent), { email, at: Date.now() }];
      try {
        localStorage.setItem(KEY, JSON.stringify(links));
      } catch {
        // As above.
      }
      setSent(links);
      setUntil(nextLinkAt(links, email));
    },
    [sent],
  );

  /** Seconds to wait before a link to this address, which may not be the last one's. */
  const waitFor = useCallback(
    (email: string) => {
      const known = stored();
      return secondsLeft(nextLinkAt(known.length > 0 ? known : sent, email));
    },
    [sent],
  );

  return { countdown, restore, record, waitFor, pause: setUntil };
}
